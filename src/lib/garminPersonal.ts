// Cliente da Edge Function garmin-personal (Garmin Connect Personal API).
import { FunctionRegion } from '@supabase/supabase-js';
import { supabase } from './supabase';

export interface GarminPersonalConnection {
  status: 'connected' | 'error' | 'expired';
  key_expires_on: string | null;
  last_sync_at: string | null;
  last_sync_summary: {
    activities: number; days: number; removedDuplicates: number; from: string; to: string;
    detailsFetched?: number; loadsFound?: number; detailsPending?: number;
  } | null;
  last_error: string | null;
}
export interface GarminPersonalStatus { eligible: boolean; connection?: GarminPersonalConnection | null }

const ERRORS: Record<string, string> = {
  invalid_key: 'A Garmin recusou a chave. Confira se copiou a chave inteira e se ela não expirou ou foi apagada.',
  rate_limited: 'A Garmin limitou as requisições. Tente de novo em alguns minutos.',
  garmin_unavailable: 'A Garmin não respondeu agora. Tente de novo em alguns minutos.',
  not_eligible: 'A integração com a Personal API está disponível apenas para a conta do dono do app.',
  unauthorized: 'Sua sessão expirou. Entre novamente.',
};
export const garminErrorMessage = (code: string | null | undefined) => ERRORS[code ?? ''] ?? 'Não foi possível concluir. Tente novamente.';

async function call<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('internal');
  // A Garmin só emite o token da Personal API para pedidos vindos de us-east-1 (as outras regiões
  // da Supabase recebem HTTP 500 com chave válida; testado em 05/12/2026). Por isso a função é
  // sempre executada na Virgínia, mesmo com o usuário no Brasil.
  const { data, error } = await supabase.functions.invoke<T>('garmin-personal', { body, region: FunctionRegion.UsEast1 });
  if (error) {
    let code = 'internal';
    try { code = (await (error as { context?: Response }).context?.json())?.error ?? code; } catch { /* corpo não-JSON */ }
    throw new Error(code);
  }
  return data as T;
}

export const garminStatus = () => call<GarminPersonalStatus>({ action: 'status' });
export const garminConnect = (apiKey: string, expiresOn: string | null) => call<{ ok: true; summary: GarminPersonalConnection['last_sync_summary'] }>({ action: 'connect', apiKey, expiresOn });
export const garminSync = () => call<{ ok: true; summary: GarminPersonalConnection['last_sync_summary'] }>({ action: 'sync' });
export const garminDisconnect = () => call<{ ok: true }>({ action: 'disconnect' });
