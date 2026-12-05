// Integração com a Garmin Connect Personal API (uso pessoal; só usuários na lista garmin_personal_access).
// Ações (POST JSON):
//   {action:'status'}                       usuário autenticado -> estado da conexão
//   {action:'connect', apiKey, expiresOn?}  valida a chave, guarda no Vault e faz a 1ª sincronização (365 dias)
//   {action:'sync'}                         sincroniza desde a última vez (com 3 dias de folga)
//   {action:'disconnect'}                   apaga a chave do Vault
//   {action:'cron'} + header x-cron-secret  sincronização diária de todas as conexões (pg_cron)
// Deploy com verify_jwt=false: a autenticação é feita aqui (JWT do usuário ou segredo do cron).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { DailyAccumulator, dateWindows, extractDetailRpe, extractDetailTrainingLoad, groupForUpsert, mapPersonalActivity, parseJsonBody, parseTokenResponse } from '../_shared/garmin-personal-map.ts';
import type { MappedActivity } from '../_shared/garmin-types.ts';

const API = 'https://personal.connectapi.garmin.com';
const TOKEN_URL = `${API}/personalapitoken-service/personal-api/personal-api-key/token`;
const ORIGINS = (Deno.env.get('APP_ORIGINS') ?? 'https://pacerest.netlify.app,http://localhost:5173').split(',');
const BACKFILL_DAYS = 365;

const log = (event: string, data: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ ts: new Date().toISOString(), fn: 'garmin-personal', event, ...data }));

function corsFor(req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

class GarminError extends Error {
  constructor(public code: 'invalid_key' | 'garmin_unavailable' | 'rate_limited', message: string) { super(message); }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// A Garmin responde 500 ao endpoint de token quando o pedido sai de regiões que não sejam us-east-1
// (testado em 05/12/2026: sa-east-1, us-east-2, us-west-1, ca-central-1 e eu-west-1 falham).
// O app e o pg_cron chamam esta função com x-region: us-east-1; aqui só registramos a região em caso de falha.
const REGION = Deno.env.get('SB_REGION') ?? 'desconhecida';

async function getToken(apiKey: string): Promise<string> {
  // O endpoint devolve o JWT em texto puro (ver cliente oficial garmin/connect-personal-api-python).
  // a Garmin às vezes responde 5xx no token: até 3 tentativas com pausa crescente
  let res = await fetch(TOKEN_URL, { method: 'POST', headers: { Accept: '*/*', Authorization: `ApiKey ${apiKey}` } });
  for (let attempt = 1; attempt < 3 && res.status >= 500; attempt++) {
    await res.body?.cancel();
    await sleep(2000 * attempt);
    res = await fetch(TOKEN_URL, { method: 'POST', headers: { Accept: '*/*', Authorization: `ApiKey ${apiKey}` } });
  }
  const text = await res.text();
  if (res.status === 401 || res.status === 403 || res.status === 400) throw new GarminError('invalid_key', `token ${res.status}`);
  if (res.status === 429) throw new GarminError('rate_limited', 'token 429');
  if (!res.ok) throw new GarminError('garmin_unavailable', `token ${res.status} (região ${REGION})`);
  const token = parseTokenResponse(text);
  // nunca registrar o corpo: ele é o próprio token
  if (!token) throw new GarminError('garmin_unavailable', `token formato inesperado (ct=${res.headers.get('content-type')}, len=${text.length})`);
  return token;
}

async function garminGet(token: string, path: string, query: Record<string, string | number> = {}, maxAttempts = 3): Promise<unknown> {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (res.status === 204 || res.status === 404) return null; // sem dados no período
    if (res.status === 429 || res.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
    if (res.status === 401 || res.status === 403) throw new GarminError('invalid_key', `${path} ${res.status}`);
    if (!res.ok) throw new GarminError('garmin_unavailable', `${path} ${res.status}`);
    const parsed = parseJsonBody(await res.text()); // 200 com corpo vazio = sem dados
    if (parsed === undefined) throw new GarminError('garmin_unavailable', `${path} JSON inválido (ct=${res.headers.get('content-type')})`);
    return parsed;
  }
  throw new GarminError('rate_limited', `${path} retries`);
}

interface SyncSummary {
  activities: number; days: number; removedDuplicates: number; from: string; to: string;
  detailsFetched: number; loadsFound: number; rpeFound: number; detailsPending: number; rateLimited: boolean;
}

// Tempo máximo gasto buscando detalhes por execução (o limite da Edge Function é 150 s).
const DETAILS_BUDGET_MS = 60_000;
// A Garmin respondeu 429 após ~90 detalhes em ~40 s; ~1 chamada/s fica bem abaixo disso.
const DETAIL_INTERVAL_MS = 1000;

async function syncUser(db: SupabaseClient, userId: string, apiKey: string, from: string, to: string): Promise<SyncSummary> {
  const token = await getToken(apiKey);
  const deadline = Date.now() + 30_000 + DETAILS_BUDGET_MS; // ~30 s para lista + métricas, depois os detalhes

  // ── Atividades (paginadas, 100 por página)
  const activities: MappedActivity[] = [];
  for (let start = 0; start < 5000; start += 100) {
    const page = await garminGet(token, '/activitylist-service/activities/search/activities', { startDate: from, endDate: to, start, limit: 100, sortOrder: 'asc' });
    const list = Array.isArray(page) ? page : [];
    for (const a of list) { const m = mapPersonalActivity(a as Record<string, unknown>); if (m) activities.push(m); }
    if (list.length < 100) break;
    await sleep(150);
  }

  // ── Métricas diárias
  const acc = new DailyAccumulator();
  acc.addDailySummaries(await garminGet(token, '/usersummary-service/v2/dailysummaries', { startDate: from, endDate: to }));
  for (const [s, e] of dateWindows(from, to, 31)) {
    acc.addSleep(await garminGet(token, '/sleep-service/sleep/dailySleepSummariesByDate', { startDate: s, endDate: e }));
    await sleep(150);
  }
  for (const [s, e] of dateWindows(from, to, 28)) {
    acc.addHrv(await garminGet(token, `/hrv-service/hrv/daily/${s}/${e}`));
    await sleep(150);
  }
  for (const [s, e] of dateWindows(from, to, 31)) {
    acc.addMaxMet(await garminGet(token, `/metrics-service/metrics/maxmet/daily/${s}/${e}`));
    await sleep(150);
  }
  const daily = acc.rows();

  // ── Gravação
  if (activities.length) {
    // campos nulos da lista (carga, VO2) não podem apagar o que o detalhe já gravou
    const rows = activities.map((a) => ({ ...a, user_id: userId, source: 'garmin_api' }));
    for (const group of groupForUpsert(rows, ['training_load', 'vo2max'])) {
      for (let i = 0; i < group.length; i += 500) {
        const { error } = await db.from('activities').upsert(group.slice(i, i + 500), { onConflict: 'user_id,external_id' });
        if (error) throw new Error(`upsert activities: ${error.code}`);
      }
    }
  }
  if (daily.length) {
    // mescla com o existente para não apagar colunas vindas de importação/outras fontes
    const { data: prev, error: prevErr } = await db.from('daily_metrics').select('*').eq('user_id', userId).gte('day', from).lte('day', to);
    if (prevErr) throw new Error(`select daily: ${prevErr.code}`);
    const byDay = new Map((prev ?? []).map((p) => [p.day as string, p]));
    const rows = daily.map((d) => {
      const base = { ...(byDay.get(d.day) ?? {}) } as Record<string, unknown>;
      delete base.updated_at;
      return { ...base, ...d, user_id: userId, source: 'garmin_api' };
    });
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from('daily_metrics').upsert(rows.slice(i, i + 500), { onConflict: 'user_id,day' });
      if (error) throw new Error(`upsert daily: ${error.code}`);
    }
  }
  const { data: removed } = await db.rpc('garmin_dedupe_activities', { p_user: userId });
  const details = await fetchTrainingLoads(db, userId, token, deadline);
  return { activities: activities.length, days: daily.length, removedDuplicates: Number(removed ?? 0), from, to, ...details };
}

/**
 * Detalhe da atividade: RPE registrado no relógio (summaryDTO.directWorkoutRpe) e, se a Garmin
 * passar a enviar, a carga oficial (summaryDTO.activityTrainingLoad; hoje vem vazia).
 * Busca as atividades ainda não consultadas, das mais recentes para as mais antigas, até o prazo;
 * o restante continua na próxima sincronização (diária ou manual).
 */
async function fetchTrainingLoads(db: SupabaseClient, userId: string, token: string, deadline: number) {
  const { data: pending, error } = await db.from('activities').select('id, external_id, rpe')
    .eq('user_id', userId).eq('source', 'garmin_api').is('garmin_detail_at', null)
    .order('start_time', { ascending: false }).limit(500);
  if (error) throw new Error(`select pending details: ${error.code}`);
  let detailsFetched = 0, loadsFound = 0, rpeFound = 0, rateLimited = false;
  for (const p of pending ?? []) {
    if (Date.now() > deadline) break;
    const gid = String(p.external_id).replace(/^garmin-/, '');
    if (!/^\d+$/.test(gid)) continue;
    let detail: unknown;
    try {
      detail = await garminGet(token, `/activity-service/activity/${gid}`, {}, 1);
    } catch (e) {
      // Limite da Garmin: para os detalhes sem derrubar a sincronização; continua na próxima.
      if (e instanceof GarminError && e.code === 'rate_limited') { rateLimited = true; break; }
      throw e;
    }
    const load = extractDetailTrainingLoad(detail);
    const rpe = extractDetailRpe(detail);
    const upd: Record<string, unknown> = { garmin_detail_at: new Date().toISOString() };
    if (load != null) { upd.training_load = load; loadsFound++; }
    // RPE do relógio só preenche se o usuário ainda não informou um no app
    if (rpe != null && p.rpe == null) { upd.rpe = rpe; upd.rpe_source = 'garmin'; rpeFound++; }
    const { error: updErr } = await db.from('activities').update(upd).eq('id', p.id);
    if (updErr) throw new Error(`update detail: ${updErr.code}`);
    detailsFetched++;
    await sleep(DETAIL_INTERVAL_MS);
  }
  return { detailsFetched, loadsFound, rpeFound, detailsPending: (pending?.length ?? 0) - detailsFetched, rateLimited };
}

async function runSync(db: SupabaseClient, userId: string, full: boolean) {
  const { data: conn } = await db.from('garmin_personal_connections').select('last_sync_at').eq('user_id', userId).maybeSingle();
  const to = today();
  const from = full || !conn?.last_sync_at ? addDays(to, -BACKFILL_DAYS) : addDays(String(conn.last_sync_at).slice(0, 10), -3);
  const { data: key, error: keyErr } = await db.rpc('garmin_personal_get_key', { p_user: userId });
  if (keyErr || typeof key !== 'string') throw new Error('chave não encontrada');
  const t0 = Date.now();
  try {
    const summary = await syncUser(db, userId, key, from, to);
    await db.from('garmin_personal_connections').update({ status: 'connected', last_sync_at: new Date().toISOString(), last_sync_summary: summary, last_error: null, updated_at: new Date().toISOString() }).eq('user_id', userId);
    log('sync_ok', { user: userId, ms: Date.now() - t0, ...summary });
    return summary;
  } catch (e) {
    const code = e instanceof GarminError ? e.code : 'internal';
    await db.from('garmin_personal_connections').update({ status: code === 'invalid_key' ? 'expired' : 'error', last_error: code, updated_at: new Date().toISOString() }).eq('user_id', userId);
    log('sync_failed', { user: userId, code, detail: (e as Error).message });
    throw e;
  }
}

function errorResponse(e: unknown, cors: Record<string, string>) {
  const code = e instanceof GarminError ? e.code : 'internal';
  const status = code === 'invalid_key' ? 400 : code === 'rate_limited' ? 429 : code === 'garmin_unavailable' ? 502 : 500;
  return new Response(JSON.stringify({ error: code }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405, headers: cors });
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  let body: { action?: string; apiKey?: string; expiresOn?: string; full?: boolean };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }

  // ── Sincronização diária (pg_cron)
  if (body.action === 'cron') {
    const secret = req.headers.get('x-cron-secret') ?? '';
    const { data: ok } = await db.rpc('garmin_cron_secret_matches', { p_secret: secret });
    if (ok !== true) return json({ error: 'forbidden' }, 403);
    // 'error' = falha temporária (Garmin fora, limite): tenta de novo; só 'expired' (chave inválida) fica parado
    const { data: conns } = await db.from('garmin_personal_connections').select('user_id').in('status', ['connected', 'error']);
    const results: Record<string, string> = {};
    for (const c of conns ?? []) {
      try { await runSync(db, c.user_id, false); results[c.user_id] = 'ok'; } catch (e) { results[c.user_id] = e instanceof GarminError ? e.code : 'internal'; }
    }
    return json({ synced: results });
  }

  // ── Ações do usuário
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await db.auth.getUser(jwt);
  if (!user) return json({ error: 'unauthorized' }, 401);
  const { data: access } = await db.from('garmin_personal_access').select('user_id').eq('user_id', user.id).maybeSingle();
  const eligible = Boolean(access);

  if (body.action === 'status') {
    if (!eligible) return json({ eligible: false });
    const { data: conn } = await db.from('garmin_personal_connections').select('status,key_expires_on,last_sync_at,last_sync_summary,last_error').eq('user_id', user.id).maybeSingle();
    return json({ eligible: true, connection: conn ?? null });
  }
  if (!eligible) return json({ error: 'not_eligible' }, 403);

  try {
    if (body.action === 'connect') {
      const key = (body.apiKey ?? '').trim();
      if (key.length < 16 || key.length > 4096 || /\s/.test(key)) return json({ error: 'invalid_key' }, 400);
      const expiresOn = body.expiresOn && /^\d{4}-\d{2}-\d{2}$/.test(body.expiresOn) ? body.expiresOn : null;
      await getToken(key); // valida antes de guardar
      const { error } = await db.rpc('garmin_personal_save_key', { p_user: user.id, p_key: key, p_expires: expiresOn });
      if (error) throw new Error(`save key: ${error.code}`);
      log('connected', { user: user.id });
      const summary = await runSync(db, user.id, true);
      return json({ ok: true, summary });
    }
    if (body.action === 'sync') return json({ ok: true, summary: await runSync(db, user.id, Boolean(body.full)) });
    if (body.action === 'disconnect') {
      const { error } = await db.rpc('garmin_personal_delete', { p_user: user.id });
      if (error) throw new Error(`delete: ${error.code}`);
      log('disconnected', { user: user.id });
      return json({ ok: true });
    }
    return json({ error: 'unknown_action' }, 400);
  } catch (e) {
    // detalhe seguro: status HTTP/caminho; nunca a chave ou o token
    log('action_failed', { user: user.id, action: body.action, code: e instanceof GarminError ? e.code : 'internal', detail: (e as Error).message?.slice(0, 200) });
    return errorResponse(e, cors);
  }
});
