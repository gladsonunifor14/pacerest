// Resumo do dia para o widget do iPhone — função pura, usada pela Edge Function `widget`.
// Usa o mesmo motor de análise do app, para o widget nunca mostrar um número diferente.
import { analyze } from '../analytics/index.ts';
import type { RaceKey } from '../analytics/race.ts';
import { addDays } from '../analytics/util.ts';
import type { Dataset } from '../types.ts';

export type WidgetLevel = 'good' | 'caution' | 'bad' | 'unknown';

export interface WidgetSummary {
  v: 1;
  asOf: string;
  /** dia da última noite com índice de recuperação (no máximo 2 dias atrás) */
  indexDay: string | null;
  /** 0–100; 50 = o normal da pessoa */
  index: number | null;
  indexText: string;
  indexLevel: WidgetLevel;
  /** veredito dos últimos 7 dias (o mesmo da tela Recovery) */
  verdict: { level: WidgetLevel; text: string };
  hrv: number | null;
  rhr: number | null;
  sleepMin: number | null;
  load7: { day: string; load: number }[];
  loadText: string;
  longRunKm: number | null;
  /** tempos previstos hoje, em segundos; deltaS negativo = mais rápido que há 30 dias */
  races: { key: RaceKey; meters: number; seconds: number; deltaS: number | null }[];
}

const VERDICT = { good: 'Bem recuperado', caution: 'No limite', bad: 'Descanse hoje', unknown: 'Sem dados' } as const;
const LOAD = {
  high: 'Carga subindo muito rápido', caution: 'Carga subindo rápido', optimal: 'Carga estável',
  low: 'Carga abaixo do habitual', unknown: 'Carga: histórico insuficiente',
} as const;

const BRT_MS = 3 * 3_600_000;
/** A função roda em UTC: desloca o início dos treinos para o dia de Brasília (UTC−3, sem horário de verão). */
export function toBrasiliaDays(ds: Dataset): Dataset {
  return { ...ds, activities: ds.activities.map((a) => ({ ...a, start_time: new Date(Date.parse(a.start_time) - BRT_MS).toISOString() })) };
}

export function widgetSummary(ds: Dataset, asOf: string): WidgetSummary {
  const a = analyze(ds, asOf);
  const from = addDays(asOf, -2);
  const recent = a.recovery.days.filter((d) => d.day >= from && d.day <= asOf).reverse();
  const last = <K extends 'hrv' | 'rhr' | 'sleepH'>(k: K) => recent.find((d) => d[k] != null)?.[k] ?? null;
  const night = recent.find((d) => d.recoveryIndex != null) ?? null;
  const index = night?.recoveryIndex ?? null;
  const sleepH = last('sleepH');
  const loads = new Map(a.load.series.map((p) => [p.day, p.load]));
  const v = a.recovery.verdict.level;
  return {
    v: 1,
    asOf,
    indexDay: night?.day ?? null,
    index,
    indexText: index == null ? 'Sem noite recente' : index >= 60 ? 'Acima do seu normal' : index >= 40 ? 'No seu normal' : 'Abaixo do seu normal',
    indexLevel: index == null ? 'unknown' : index >= 40 ? 'good' : index >= 25 ? 'caution' : 'bad',
    verdict: { level: v, text: VERDICT[v] },
    hrv: last('hrv'),
    rhr: last('rhr'),
    sleepMin: sleepH == null ? null : Math.round(sleepH * 60),
    load7: Array.from({ length: 7 }, (_, i) => addDays(asOf, i - 6)).map((day) => ({ day, load: Math.round(loads.get(day) ?? 0) })),
    loadText: LOAD[a.load.current?.risk ?? 'unknown'],
    longRunKm: a.load.longRun?.capKm ?? null,
    races: a.races.flatMap((r) => (r.now == null ? [] : [{ key: r.key, meters: r.meters, seconds: r.now, deltaS: r.deltaS }])),
  };
}
