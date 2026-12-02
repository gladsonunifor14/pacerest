import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && key && !url.includes('SEU-PROJETO'));
export const whatsappOtpEnabled = import.meta.env.VITE_ENABLE_WHATSAPP_OTP === 'true';
export const garminApiEnabled = import.meta.env.VITE_ENABLE_GARMIN_API === 'true';

/**
 * Cliente Supabase com sessão persistida em COOKIES (via @supabase/ssr), não em localStorage.
 * - maxAge de 400 dias (limite dos navegadores): o usuário permanece logado sem pedir novo código;
 * - o refresh token é rotacionado automaticamente a cada renovação do access token (1 h);
 * - SameSite=Lax + Secure reduzem CSRF e vazamento em HTTP.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createBrowserClient(url!, key!, {
      cookieOptions: {
        name: 'pacerest-auth',
        maxAge: 60 * 60 * 24 * 400,
        sameSite: 'lax',
        secure: location.protocol === 'https:',
        path: '/',
      },
      auth: { flowType: 'pkce', autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    })
  : null;

/** Mensagens de erro do Supabase Auth em português (sem vazar detalhes internos). */
export function authErrorMessage(err: unknown): string {
  const msg = (err as { message?: string; status?: number })?.message ?? '';
  const status = (err as { status?: number })?.status;
  if (status === 429 || /rate limit|too many/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  if (/expired|invalid/i.test(msg) && /otp|token/i.test(msg)) return 'Código inválido ou expirado. Solicite um novo código.';
  if (/signups not allowed|user not found/i.test(msg)) return 'Não encontramos uma conta com este e-mail. Crie sua conta.';
  if (/database error/i.test(msg)) return 'Não foi possível criar a conta. Verifique nome e celular e tente novamente.';
  if (/network|fetch/i.test(msg)) return 'Sem conexão. Verifique sua internet.';
  return 'Algo deu errado. Tente novamente.';
}
