import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { analyze, type Analysis } from './analytics';
import { toDay } from './analytics/util';
import { useAuth } from './auth';
import { demoDataset } from './demo';
import { supabase } from './supabase';
import type { Activity, DailyMetric, Dataset, Profile } from './types';

interface DataState {
  loading: boolean;
  error: string | null;
  dataset: Dataset;
  profile: Profile | null;
  analysis: Analysis;
  asOf: string;
  isEmpty: boolean;
  reload: () => Promise<void>;
  setProfile: (p: Profile) => void;
  /** Define o RPE (1–10) de uma atividade; null volta à estimativa pela FC. */
  setRpe: (externalId: string, rpe: number | null) => Promise<void>;
  /** Onboarding: marca explicações de métricas como vistas, conclui ou reinicia o tour. */
  markTipsSeen: (ids: string[]) => void;
  completeOnboarding: () => Promise<void>;
  resetOnboarding: () => Promise<void>;
  /** Volta a mostrar as explicações de métricas (mantém o tour concluído). */
  resetTips: () => Promise<void>;
}

export const PROFILE_COLS = 'id,full_name,phone_whatsapp,theme,max_hr,created_at,report_email,onboarding_completed_at,seen_tips';

// Modo demonstração: o progresso do tour vale para a aba (sessionStorage), sem tocar no servidor.
const DEMO_ONB = 'pacerest-demo-onboarding';
interface DemoOnb { done: string | null; tips: string[] }
function readDemoOnb(): DemoOnb {
  try { return { done: null, tips: [], ...JSON.parse(sessionStorage.getItem(DEMO_ONB) ?? '{}') }; } catch { return { done: null, tips: [] }; }
}
function writeDemoOnb(v: DemoOnb) {
  try { sessionStorage.setItem(DEMO_ONB, JSON.stringify(v)); } catch { /* ignore */ }
}

const ACT_COLS = 'external_id,source,start_time,sport,distance_m,duration_s,avg_hr,max_hr,elevation_gain_m,aerobic_te,anaerobic_te,training_load,vo2max,hr_zone_s,rpe,rpe_source';
const DAILY_COLS = 'day,vo2max,hrv_night_ms,resting_hr,sleep_seconds,deep_sleep_seconds,rem_sleep_seconds,light_sleep_seconds,awake_seconds,sleep_score,spo2_avg,respiration_avg,stress_avg,body_battery_high,body_battery_low';

/** Busca paginada (o PostgREST limita a 1000 linhas por requisição). */
async function fetchAll<T>(table: string, cols: string, order: string, since: string, sinceCol: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!.from(table).select(cols).gte(sinceCol, since).order(order).range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const EMPTY: Dataset = { activities: [], daily: [], maxHr: null };
const Ctx = createContext<DataState | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const { session, demo } = useAuth();
  const [dataset, setDataset] = useState<Dataset>(EMPTY);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const asOf = toDay(new Date());

  const reload = useCallback(async () => {
    setError(null);
    if (demo || !supabase || !session) {
      setDataset(demo ? demoDataset(asOf) : EMPTY);
      const onb = demo ? readDemoOnb() : null;
      setProfile(onb ? { id: 'demo', full_name: 'Atleta Demonstração', phone_whatsapp: '+5585999999999', theme: 'system', max_hr: null, created_at: new Date().toISOString(), onboarding_completed_at: onb.done, seen_tips: onb.tips } : null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const since = new Date(Date.now() - 400 * 86_400_000);
      const [prof, acts, daily] = await Promise.all([
        supabase.from('profiles').select(PROFILE_COLS).eq('id', session.user.id).single(),
        // atividades: todo o histórico (visão anual do ritmo); métricas diárias: 400 dias bastam para as análises
        fetchAll<Activity>('activities', ACT_COLS, 'start_time', '2000-01-01T00:00:00Z', 'start_time'),
        fetchAll<DailyMetric>('daily_metrics', DAILY_COLS, 'day', toDay(since), 'day'),
      ]);
      if (prof.error) throw prof.error;
      setProfile(prof.data as Profile);
      setDataset({ activities: acts, daily, maxHr: prof.data?.max_hr ?? null });
    } catch (e) {
      console.error(e);
      setError('Não foi possível carregar seus dados. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [session, demo, asOf]);

  useEffect(() => { void reload(); }, [reload]);

  const analysis = useMemo(() => analyze(dataset, asOf), [dataset, asOf]);

  const setRpe = useCallback(async (externalId: string, rpe: number | null) => {
    const patch = { rpe, rpe_source: rpe == null ? null : ('manual' as const) };
    if (!demo && supabase && session) {
      const { error } = await supabase.from('activities').update(patch).eq('external_id', externalId);
      if (error) throw error;
    }
    setDataset((d) => ({ ...d, activities: d.activities.map((a) => (a.external_id === externalId ? { ...a, ...patch } : a)) }));
  }, [demo, session]);

  // Atualização otimista do perfil + gravação no servidor (ou sessionStorage no modo demonstração).
  const patchOnboarding = useCallback(async (patch: Partial<Pick<Profile, 'onboarding_completed_at' | 'seen_tips'>>) => {
    setProfile((p) => (p ? { ...p, ...patch } : p));
    if (demo || !supabase || !session) {
      const cur = readDemoOnb();
      writeDemoOnb({ done: patch.onboarding_completed_at !== undefined ? patch.onboarding_completed_at ?? null : cur.done, tips: patch.seen_tips ?? cur.tips });
      return;
    }
    const { error } = await supabase.from('profiles').update(patch).eq('id', session.user.id);
    if (error) console.error(error);
  }, [demo, session]);

  const markTipsSeen = useCallback((ids: string[]) => {
    const cur = profile?.seen_tips ?? [];
    const next = [...new Set([...cur, ...ids])].slice(-100);
    if (next.length === cur.length) return;
    void patchOnboarding({ seen_tips: next });
  }, [profile, patchOnboarding]);
  const completeOnboarding = useCallback(() => patchOnboarding({ onboarding_completed_at: new Date().toISOString() }), [patchOnboarding]);
  const resetOnboarding = useCallback(() => patchOnboarding({ onboarding_completed_at: null, seen_tips: [] }), [patchOnboarding]);
  const resetTips = useCallback(() => patchOnboarding({ seen_tips: [] }), [patchOnboarding]);

  const value: DataState = {
    loading, error, dataset, profile, analysis, asOf, reload, setProfile, setRpe, markTipsSeen, completeOnboarding, resetOnboarding, resetTips,
    isEmpty: dataset.activities.length === 0 && dataset.daily.length === 0,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useData fora do DataProvider');
  return v;
}
