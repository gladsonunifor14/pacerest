// Relatório semanal por e-mail (segunda, 07:00 de Brasília, via pg_cron).
// Ações (POST JSON):
//   {action:'cron'}    + header x-cron-secret: envia a semana anterior a quem ativou report_email
//   {action:'preview', user_id} + x-cron-secret: devolve o relatório sem enviar (diagnóstico)
//   {action:'test'}    usuário autenticado: envia agora o relatório da última semana para o próprio e-mail
// Canais: 'email' (Resend). WhatsApp fica preparado (mesmo texto em report.text), aguardando provedor.
// Deploy com verify_jwt=false: a autenticação é feita aqui (JWT do usuário ou segredo do cron).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { buildWeeklyReport, lastCompleteWeekStart } from '../../../src/lib/report/weekly.ts';
import type { Activity, DailyMetric, Dataset } from '../../../src/lib/types.ts';

const APP_URL = Deno.env.get('APP_URL') ?? 'https://pacerest.netlify.app';
const FROM = Deno.env.get('REPORT_FROM') ?? 'PaceRest <relatorio@360cash.tech>';
const ORIGINS = (Deno.env.get('APP_ORIGINS') ?? 'https://pacerest.netlify.app,http://localhost:5173').split(',');
const TZ = 'America/Sao_Paulo';

const log = (event: string, data: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ ts: new Date().toISOString(), fn: 'weekly-report', event, ...data }));

const todayInTz = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const ACT_COLS = 'external_id,source,start_time,sport,distance_m,duration_s,avg_hr,max_hr,elevation_gain_m,aerobic_te,anaerobic_te,training_load,vo2max,hr_zone_s,rpe,rpe_source';
const DAILY_COLS = 'day,vo2max,hrv_night_ms,resting_hr,sleep_seconds,deep_sleep_seconds,rem_sleep_seconds,light_sleep_seconds,awake_seconds,sleep_score,spo2_avg,respiration_avg,stress_avg,body_battery_high,body_battery_low';

async function fetchAll<T>(db: SupabaseClient, table: string, cols: string, userId: string, order: string, since?: { col: string; value: string }) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db.from(table).select(cols).eq('user_id', userId).order(order).range(from, from + 999);
    if (since) q = q.gte(since.col, since.value);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.code}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function loadUser(db: SupabaseClient, userId: string) {
  const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: profile }, activities, daily, { data: u }] = await Promise.all([
    db.from('profiles').select('full_name,max_hr,report_email').eq('id', userId).single(),
    fetchAll<Activity>(db, 'activities', ACT_COLS, userId, 'start_time'),
    fetchAll<DailyMetric>(db, 'daily_metrics', DAILY_COLS, userId, 'day', { col: 'day', value: since }),
    db.auth.admin.getUserById(userId),
  ]);
  const ds: Dataset = { activities, daily, maxHr: profile?.max_hr ?? null };
  return { ds, name: profile?.full_name ?? '', email: u?.user?.email ?? null, optedIn: Boolean(profile?.report_email) };
}

async function sendEmail(to: string, report: { subject: string; html: string; text: string }) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) throw new Error('RESEND_API_KEY ausente');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM, to: [to], subject: report.subject, html: report.html, text: report.text,
      headers: { 'List-Unsubscribe': `<${APP_URL}/perfil>` },
    }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}`);
  return (await res.json() as { id?: string }).id ?? null;
}

/** Envia a semana `weekStart` para um usuário, com registro idempotente em weekly_reports. */
async function deliver(db: SupabaseClient, userId: string, weekStart: string) {
  const { data: claimed } = await db.from('weekly_reports')
    .insert({ user_id: userId, week_start: weekStart, channel: 'email', status: 'sending' })
    .select('user_id').maybeSingle();
  if (!claimed) return 'already_sent'; // conflito de chave: esta semana já foi (ou está sendo) enviada
  try {
    const u = await loadUser(db, userId);
    if (!u.email || !u.optedIn) {
      await db.from('weekly_reports').update({ status: 'skipped', error: !u.email ? 'sem e-mail' : 'desativado' }).match({ user_id: userId, week_start: weekStart, channel: 'email' });
      return 'skipped';
    }
    const report = buildWeeklyReport(u.ds, { name: u.name, weekStart, appUrl: APP_URL });
    if (!report.hasData) {
      await db.from('weekly_reports').update({ status: 'skipped', error: 'sem dados na semana' }).match({ user_id: userId, week_start: weekStart, channel: 'email' });
      return 'no_data';
    }
    await sendEmail(u.email, report);
    await db.from('weekly_reports').update({ status: 'sent', sent_at: new Date().toISOString(), error: null }).match({ user_id: userId, week_start: weekStart, channel: 'email' });
    return 'sent';
  } catch (e) {
    const msg = (e as Error).message.slice(0, 120);
    await db.from('weekly_reports').update({ status: 'failed', error: msg }).match({ user_id: userId, week_start: weekStart, channel: 'email' });
    log('deliver_failed', { user: userId, weekStart, detail: msg });
    return 'failed';
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin') ?? '';
  const cors = {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405, headers: cors });
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  let body: { action?: string; user_id?: string; week_start?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const weekStart = body.week_start && /^\d{4}-\d{2}-\d{2}$/.test(body.week_start) ? body.week_start : lastCompleteWeekStart(todayInTz());

  if (body.action === 'cron' || body.action === 'preview') {
    const { data: ok } = await db.rpc('report_cron_secret_matches', { p_secret: req.headers.get('x-cron-secret') ?? '' });
    if (ok !== true) return json({ error: 'forbidden' }, 403);
    if (body.action === 'preview') {
      if (!body.user_id) return json({ error: 'user_id' }, 400);
      const u = await loadUser(db, body.user_id);
      return json({ weekStart, ...buildWeeklyReport(u.ds, { name: u.name, weekStart, appUrl: APP_URL }) });
    }
    const { data: users } = await db.from('profiles').select('id').eq('report_email', true);
    const results: Record<string, number> = {};
    for (const u of users ?? []) {
      const r = await deliver(db, u.id, weekStart);
      results[r] = (results[r] ?? 0) + 1;
    }
    log('cron_done', { weekStart, ...results });
    return json({ weekStart, results });
  }

  if (body.action === 'test') {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user?.email) return json({ error: 'unauthorized' }, 401);
    // limite simples: 3 testes por hora por usuário
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const { count } = await db.from('weekly_report_tests').select('user_id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', hourAgo);
    if ((count ?? 0) >= 3) return json({ error: 'rate_limited' }, 429);
    await db.from('weekly_report_tests').insert({ user_id: user.id });
    try {
      const u = await loadUser(db, user.id);
      const report = buildWeeklyReport(u.ds, { name: u.name, weekStart, appUrl: APP_URL });
      if (!report.hasData) return json({ error: 'no_data', weekStart }, 422);
      await sendEmail(user.email, report);
      log('test_sent', { user: user.id, weekStart });
      return json({ ok: true, weekStart, to: user.email });
    } catch (e) {
      log('test_failed', { user: user.id, detail: (e as Error).message.slice(0, 120) });
      return json({ error: 'send_failed' }, 502);
    }
  }
  return json({ error: 'unknown_action' }, 400);
});
