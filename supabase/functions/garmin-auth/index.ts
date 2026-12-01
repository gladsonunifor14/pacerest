// OAuth 2.0 + PKCE com a Garmin Connect Developer Program (Health/Activity API).
// POST {action:'start'} (usuário autenticado)  -> devolve URL de autorização da Garmin
// GET  ?code=&state=  (redirect da Garmin)      -> troca o code por tokens e volta ao app
// Requer secrets: GARMIN_CLIENT_ID, GARMIN_CLIENT_SECRET, APP_URL.
// Confirme as URLs abaixo no portal da Garmin ao receber a aprovação do programa.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { admin, APP_URL, cors, json, log } from '../_shared/admin.ts';

const AUTHORIZE_URL = 'https://connect.garmin.com/oauth2Confirm';
const TOKEN_URL = 'https://diauth.garmin.com/di-oauth2-service/oauth/token';
const USER_ID_URL = 'https://apis.garmin.com/wellness-api/rest/user/id';
const CALLBACK = `${Deno.env.get('SUPABASE_URL')}/functions/v1/garmin-auth`;

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n = 48) => b64url(crypto.getRandomValues(new Uint8Array(n)));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  const db = admin();

  // ── 1. Início: exige JWT do usuário
  if (req.method === 'POST') {
    const auth = req.headers.get('Authorization') ?? '';
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'unauthorized' }, 401);

    const verifier = random(64);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const state = random(24);
    const { error } = await db.from('garmin_connections').upsert({ user_id: user.id, status: 'pending', pkce_verifier: verifier, oauth_state: state, updated_at: new Date().toISOString() });
    if (error) { log('garmin_start_failed', { code: error.code }); return json({ error: 'internal' }, 500); }

    const q = new URLSearchParams({
      response_type: 'code',
      client_id: Deno.env.get('GARMIN_CLIENT_ID')!,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      redirect_uri: CALLBACK,
      state,
    });
    log('garmin_start', { user: user.id });
    return json({ url: `${AUTHORIZE_URL}?${q}` });
  }

  // ── 2. Callback da Garmin
  if (req.method === 'GET') {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const back = (s: string) => Response.redirect(`${APP_URL}/perfil?garmin=${s}`, 302);
    if (!code || !state) return back('erro');

    const { data: conn } = await db.from('garmin_connections').select('user_id, pkce_verifier').eq('oauth_state', state).maybeSingle();
    if (!conn?.pkce_verifier) return back('erro');

    const tokenRes = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: Deno.env.get('GARMIN_CLIENT_ID')!,
        client_secret: Deno.env.get('GARMIN_CLIENT_SECRET')!,
        code,
        code_verifier: conn.pkce_verifier,
        redirect_uri: CALLBACK,
      }),
    });
    if (!tokenRes.ok) { log('garmin_token_failed', { status: tokenRes.status }); await db.from('garmin_connections').update({ status: 'error', oauth_state: null, pkce_verifier: null }).eq('user_id', conn.user_id); return back('erro'); }
    const tok = await tokenRes.json() as { access_token: string; refresh_token: string; expires_in: number };

    const idRes = await fetch(USER_ID_URL, { headers: { Authorization: `Bearer ${tok.access_token}` } });
    const garminUserId = idRes.ok ? ((await idRes.json()) as { userId: string }).userId : null;

    await db.from('garmin_connections').update({
      garmin_user_id: garminUserId,
      access_token: tok.access_token,
      refresh_token: tok.refresh_token,
      expires_at: new Date(Date.now() + tok.expires_in * 1000).toISOString(),
      status: 'connected',
      oauth_state: null,
      pkce_verifier: null,
      updated_at: new Date().toISOString(),
    }).eq('user_id', conn.user_id);
    log('garmin_connected', { user: conn.user_id });
    return back('ok');
  }
  return json({ error: 'method not allowed' }, 405);
});
