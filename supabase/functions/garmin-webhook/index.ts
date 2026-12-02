// Recebe notificações PUSH da Garmin Health/Activity API (dailies, sleeps, hrv, activities, ...)
// e grava em activities/daily_metrics. Configure no portal Garmin a URL:
//   https://<projeto>.supabase.co/functions/v1/garmin-webhook?token=<GARMIN_WEBHOOK_TOKEN>
// Deploy com --no-verify-jwt (a Garmin não envia JWT); a autenticação é pelo token secreto na URL.
import { admin, log } from '../_shared/admin.ts';
import { extractGarmin } from '../_shared/garmin-map.ts';

const MAX_BODY = 5 * 1024 * 1024;

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const token = new URL(req.url).searchParams.get('token') ?? '';
  const expected = Deno.env.get('GARMIN_WEBHOOK_TOKEN') ?? '';
  if (!expected || !safeEqual(token, expected)) return new Response('forbidden', { status: 403 });
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return new Response('too large', { status: 413 });

  let body: Record<string, unknown[]>;
  try { body = await req.json(); } catch { return new Response('bad json', { status: 400 }); }
  const db = admin();

  // Agrupa itens por userId Garmin
  const byUser = new Map<string, Record<string, unknown[]>>();
  for (const [kind, items] of Object.entries(body)) {
    if (!Array.isArray(items)) continue;
    for (const it of items as Record<string, unknown>[]) {
      const gid = String(it.userId ?? '');
      if (!gid) continue;
      const g = byUser.get(gid) ?? {};
      (g[kind] ??= []).push(it);
      byUser.set(gid, g);
    }
  }

  let ok = 0;
  for (const [gid, payload] of byUser) {
    const { data: conn } = await db.from('garmin_connections').select('user_id').eq('garmin_user_id', gid).eq('status', 'connected').maybeSingle();
    if (!conn) continue;
    // Usuário revogou o acesso na Garmin
    if (payload.deregistrations?.length || payload.userPermissionsChange?.length) {
      await db.from('garmin_connections').update({ status: 'revoked', access_token: null, refresh_token: null }).eq('user_id', conn.user_id);
      continue;
    }
    const { activities, daily } = extractGarmin(payload);
    if (activities.length) {
      const { error } = await db.from('activities').upsert(activities.map((a) => ({ ...a, user_id: conn.user_id, source: 'garmin_api' })), { onConflict: 'user_id,external_id' });
      if (error) log('webhook_activities_failed', { code: error.code });
    }
    for (const d of daily) {
      // merge campo a campo (cada push traz só um tipo de resumo)
      const { data: prev } = await db.from('daily_metrics').select('*').eq('user_id', conn.user_id).eq('day', d.day).maybeSingle();
      const { error } = await db.from('daily_metrics').upsert({ ...(prev ?? {}), ...d, user_id: conn.user_id, source: 'garmin_api' }, { onConflict: 'user_id,day' });
      if (error) log('webhook_daily_failed', { code: error.code });
    }
    ok += activities.length + daily.length;
  }
  log('webhook_processed', { users: byUser.size, records: ok });
  // Garmin espera 200 rápido; erros individuais ficam no log
  return new Response('ok', { status: 200 });
});
