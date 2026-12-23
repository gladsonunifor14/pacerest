// Widget do iPhone (Scriptable).
//   GET  + Authorization: Bearer prw_…   resumo do dia (só leitura), autenticado pelo código do widget
//   POST + JWT do usuário:
//     {action:'status'}  se há código ativo e quando foi usado
//     {action:'create'}  gera um código novo (o anterior deixa de valer); é mostrado uma única vez
//     {action:'revoke'}  cancela o código
// Deploy com verify_jwt=false: a autenticação é feita aqui. Nunca registrar o código em log.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { toBrasiliaDays, widgetSummary } from '../../../src/lib/widget/summary.ts';
import type { Activity, DailyMetric } from '../../../src/lib/types.ts';

const ORIGINS = (Deno.env.get('APP_ORIGINS') ?? 'https://pacerest.netlify.app,http://localhost:5173').split(',');
const TOKEN_RE = /^prw_[A-Za-z0-9_-]{43}$/;
const ACT_COLS = 'external_id,source,start_time,sport,distance_m,duration_s,avg_hr,max_hr,elevation_gain_m,aerobic_te,anaerobic_te,training_load,vo2max,hr_zone_s,rpe,rpe_source';
const DAILY_COLS = 'day,vo2max,hrv_night_ms,resting_hr,sleep_seconds,deep_sleep_seconds,rem_sleep_seconds,light_sleep_seconds,awake_seconds,sleep_score,spo2_avg,respiration_avg,stress_avg,body_battery_high,body_battery_low';

const log = (event: string, data: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ ts: new Date().toISOString(), fn: 'widget', event, ...data }));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return 'prw_' + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function fetchAll<T>(db: SupabaseClient, table: string, cols: string, userId: string, order: string, since?: string) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db.from(table).select(cols).eq('user_id', userId).order(order).range(from, from + 999);
    if (since) q = q.gte(order, since);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.code}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin') ?? '';
  const cors = {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');

  try {
    if (req.method === 'GET') {
      if (!TOKEN_RE.test(bearer)) return json({ error: 'invalid_code' }, 401);
      const { data: row, error } = await db.from('widget_tokens')
        .update({ last_used_at: new Date().toISOString() }).eq('token_hash', await sha256(bearer)).select('user_id').maybeSingle();
      if (error) throw new Error(`token: ${error.code}`);
      if (!row) return json({ error: 'invalid_code' }, 401);
      const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
      const [profile, activities, daily] = await Promise.all([
        db.from('profiles').select('max_hr').eq('id', row.user_id).single(),
        fetchAll<Activity>(db, 'activities', ACT_COLS, row.user_id, 'start_time'),
        fetchAll<DailyMetric>(db, 'daily_metrics', DAILY_COLS, row.user_id, 'day', since),
      ]);
      if (profile.error) throw new Error(`profiles: ${profile.error.code}`);
      return json(widgetSummary(toBrasiliaDays({ activities, daily, maxHr: profile.data.max_hr ?? null }), today()));
    }

    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const { data: { user } } = await db.auth.getUser(bearer);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const { action } = await req.json().catch(() => ({})) as { action?: string };
    if (action === 'status') {
      const { data, error } = await db.from('widget_tokens').select('created_at,last_used_at').eq('user_id', user.id).maybeSingle();
      if (error) throw new Error(`status: ${error.code}`);
      return json({ token: data });
    }
    if (action === 'create') {
      const code = newToken();
      const { error } = await db.from('widget_tokens').upsert({ user_id: user.id, token_hash: await sha256(code), created_at: new Date().toISOString(), last_used_at: null });
      if (error) throw new Error(`create: ${error.code}`);
      log('code_created', { user: user.id });
      return json({ code });
    }
    if (action === 'revoke') {
      const { error } = await db.from('widget_tokens').delete().eq('user_id', user.id);
      if (error) throw new Error(`revoke: ${error.code}`);
      log('code_revoked', { user: user.id });
      return json({ ok: true });
    }
    return json({ error: 'unknown_action' }, 400);
  } catch (e) {
    log('failed', { method: req.method, detail: (e as Error).message.slice(0, 120) });
    return json({ error: 'internal' }, 500);
  }
});
