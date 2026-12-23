// Cliente da Edge Function `widget`: gera e cancela o código de acesso do widget do iPhone.
import { supabase } from '../supabase';

export interface WidgetCode { created_at: string; last_used_at: string | null }

async function call<T>(action: 'status' | 'create' | 'revoke'): Promise<T> {
  if (!supabase) throw new Error('internal');
  const { data, error } = await supabase.functions.invoke<T>('widget', { body: { action } });
  if (error) throw error;
  return data as T;
}

export const widgetStatus = () => call<{ token: WidgetCode | null }>('status');
export const createWidgetCode = () => call<{ code: string }>('create');
export const revokeWidgetCode = () => call<{ ok: true }>('revoke');
