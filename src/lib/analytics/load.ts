// Carga de treino: diária, aguda (7d), crônica (28d) e relação aguda:crônica (ACWR).
import type { Activity, DailyMetric } from '../types.ts';
import { addDays, dayRange, isRun, mean, median, round, toDay } from './util.ts';
import { sessionLoad, type RpeCalibration } from './sport.ts';

export interface LoadPoint {
  day: string;
  load: number;
  acute: number;
  chronic: number;
  acwr: number | null;
  risk: RiskLevel;
}

export type RiskLevel = 'low' | 'optimal' | 'caution' | 'high' | 'unknown';

export interface RiskPeriod {
  start: string;
  end: string;
  days: number;
  level: 'caution' | 'high';
  peakAcwr: number;
  peakDay: string;
}

/** Corrida mais longa que a maior dos 30 dias anteriores (Frandsen et al., Br J Sports Med 2025). */
export interface RunSpike {
  day: string;
  km: number;
  longestKm: number; // maior corrida nos 30 dias anteriores
  pct: number; // quanto passou da maior corrida (%)
  band: '10-30' | '30-100' | '>100';
}

export interface LoadAnalysis {
  series: LoadPoint[];
  periods: RiskPeriod[];
  current: LoadPoint | null;
  weeklyJumps: { weekStart: string; pct: number }[];
  monotony: number | null; // Foster (últimos 7 dias)
  strain: number | null; // Foster: carga semanal × monotonia
  spikes: RunSpike[]; // últimos 120 dias
  /** maior corrida dos últimos 30 dias e o limite sugerido (+10%) para a próxima */
  longRun: { longestKm: number; capKm: number } | null;
}

/**
 * Carga de uma atividade = esforço percebido × duração (session RPE de Foster), em UA.
 * Vale para todos os esportes; sem RPE informado, o RPE é estimado pela FC (ver sport.ts).
 * A "carga de treino" da Garmin não é usada: a Personal API não a fornece e misturar
 * escalas diferentes distorceria a relação aguda:crônica.
 */
export function activityLoad(a: Activity, maxHr: number, restHr: number, cal: RpeCalibration | null = null): number {
  return sessionLoad(a, maxHr, restHr, cal);
}

/**
 * Faixas de CONTEXTO da relação aguda:crônica (não são limiares de risco validados para corrida:
 * as meta-análises recentes mostram associação pequena e heterogênea com lesão).
 * low < 0,8 · optimal 0,8–1,3 (estável) · caution 1,3–1,5 (subindo rápido) · high > 1,5 (subindo muito rápido).
 */
export function classifyAcwr(acwr: number | null): RiskLevel {
  if (acwr == null) return 'unknown';
  if (acwr > 1.5) return 'high';
  if (acwr > 1.3) return 'caution';
  if (acwr >= 0.8) return 'optimal';
  return 'low';
}

/**
 * FC máxima: a informada no perfil; senão o percentil 98 da FC máxima das atividades dos últimos
 * 12 meses (descarta picos isolados do sensor). Fórmulas por idade erram ~±10 bpm e o app não coleta idade.
 */
export function estimateMaxHr(activities: Activity[], profileMax: number | null, asOf?: string): number {
  if (profileMax) return profileMax;
  const plausible = (a: Activity) => a.max_hr != null && a.max_hr >= 120 && a.max_hr <= 230;
  let pool = activities.filter(plausible);
  if (asOf) {
    const year = pool.filter((a) => { const d = toDay(a.start_time); return d > addDays(asOf, -365) && d <= asOf; });
    if (year.length >= 10) pool = year;
  }
  const maxes = pool.map((a) => a.max_hr!).sort((a, b) => b - a);
  if (maxes.length >= 5) return maxes[Math.floor(maxes.length * 0.02)];
  return maxes[0] ?? 190;
}

/** Picos de distância em corridas isoladas: corrida > 110% da mais longa dos 30 dias anteriores. */
export function runSpikes(activities: Activity[], asOf: string, lookbackDays = 120): { spikes: RunSpike[]; longRun: LoadAnalysis['longRun'] } {
  const runs = activities
    .filter((a) => isRun(a.sport) && (a.distance_m ?? 0) >= 1000 && toDay(a.start_time) <= asOf)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const longestBefore = (t: string, day: string) => {
    const from = addDays(day, -30);
    const prev = runs.filter((r) => r.start_time < t && toDay(r.start_time) >= from);
    return prev.length >= 3 ? Math.max(...prev.map((r) => r.distance_m!)) : null;
  };
  const spikes: RunSpike[] = [];
  for (const r of runs) {
    const day = toDay(r.start_time);
    if (day <= addDays(asOf, -lookbackDays)) continue;
    const longest = longestBefore(r.start_time, day);
    if (!longest) continue;
    const ratio = r.distance_m! / longest;
    if (ratio <= 1.1) continue;
    const pct = (ratio - 1) * 100;
    spikes.push({ day, km: round(r.distance_m! / 1000, 1), longestKm: round(longest / 1000, 1), pct: round(pct, 1), band: pct > 100 ? '>100' : pct > 30 ? '30-100' : '10-30' });
  }
  const last30 = runs.filter((r) => toDay(r.start_time) > addDays(asOf, -30));
  const longRun = last30.length >= 3
    ? (() => { const km = Math.max(...last30.map((r) => r.distance_m!)) / 1000; return { longestKm: round(km, 1), capKm: round(km * 1.1, 1) }; })()
    : null;
  return { spikes, longRun };
}

export function estimateRestHr(daily: DailyMetric[]): number {
  return median(daily.map((d) => d.resting_hr ?? 0).filter((x) => x > 0)) ?? 55;
}

export function analyzeLoad(
  activities: Activity[],
  daily: DailyMetric[],
  maxHr: number,
  asOf: string,
  windowDays = 120,
  cal: RpeCalibration | null = null,
): LoadAnalysis {
  const restHr = estimateRestHr(daily);
  const byDay = new Map<string, number>();
  for (const a of activities) {
    const d = toDay(a.start_time);
    byDay.set(d, (byDay.get(d) ?? 0) + activityLoad(a, maxHr, restHr, cal));
  }
  const firstDay = [...byDay.keys()].sort()[0];
  const { spikes, longRun } = runSpikes(activities, asOf, windowDays);
  if (!firstDay) return { series: [], periods: [], current: null, weeklyJumps: [], monotony: null, strain: null, spikes, longRun };

  // EWMA começa no primeiro dia com dado, para "aquecer" a carga crônica
  const start = firstDay < addDays(asOf, -windowDays - 60) ? addDays(asOf, -windowDays - 60) : firstDay;
  const la = 2 / (7 + 1);
  const lc = 2 / (28 + 1);
  let acute = 0;
  let chronic = 0;
  const chronicHist: number[] = [];
  const all: LoadPoint[] = [];
  dayRange(start, asOf).forEach((day, i) => {
    const load = byDay.get(day) ?? 0;
    acute = la * load + (1 - la) * acute;
    chronic = lc * load + (1 - lc) * chronic;
    chronicHist.push(chronic);
    // ACWR "desacoplado" (Lolli et al., 2019): a crônica é a de 7 dias atrás, sem a semana aguda dentro dela.
    // Só é calculado após ~4 semanas de histórico e com base crônica mínima (UA/dia).
    const chronicPrev = i >= 7 ? chronicHist[i - 7] : null;
    const acwr = i >= 28 && chronicPrev != null && chronicPrev > 20 ? acute / chronicPrev : null;
    all.push({ day, load: round(load, 0), acute: round(acute, 1), chronic: round(chronic, 1), acwr: acwr == null ? null : round(acwr, 2), risk: classifyAcwr(acwr) });
  });
  const series = all.filter((p) => p.day > addDays(asOf, -windowDays));

  // Períodos contínuos de risco (atenção/alto)
  const periods: RiskPeriod[] = [];
  let cur: RiskPeriod | null = null;
  for (const p of series) {
    const risky = p.risk === 'high' || p.risk === 'caution';
    if (risky) {
      if (!cur) cur = { start: p.day, end: p.day, days: 0, level: 'caution', peakAcwr: 0, peakDay: p.day };
      cur.end = p.day;
      cur.days++;
      if ((p.acwr ?? 0) > cur.peakAcwr) { cur.peakAcwr = p.acwr ?? 0; cur.peakDay = p.day; }
      if (p.risk === 'high') cur.level = 'high';
    } else if (cur) { periods.push(cur); cur = null; }
  }
  if (cur) periods.push(cur);

  // Variação de carga semana a semana (>30%) — informativa: em corredores, o aumento semanal
  // não se associou a lesão (Frandsen et al., 2025); o que pesa é o pico em um treino isolado.
  const weeks: { weekStart: string; total: number }[] = [];
  for (let i = series.length - 1; i - 6 >= 0; i -= 7) {
    const slice = series.slice(i - 6, i + 1);
    weeks.unshift({ weekStart: slice[0].day, total: slice.reduce((s, p) => s + p.load, 0) });
  }
  const weeklyJumps = weeks.slice(1)
    .map((w, i) => ({ weekStart: w.weekStart, pct: weeks[i].total > 200 ? (w.total / weeks[i].total - 1) * 100 : 0 }))
    .filter((w) => w.pct > 30)
    .map((w) => ({ ...w, pct: round(w.pct, 0) }));

  // Monotonia de Foster: média / desvio-padrão da carga dos últimos 7 dias
  const last7 = series.slice(-7).map((p) => p.load);
  const m = mean(last7);
  const s = last7.length > 1 ? Math.sqrt(last7.reduce((a, b) => a + (b - (m ?? 0)) ** 2, 0) / last7.length) : null;
  const monotony = m && s ? round(m / s, 2) : null;
  const strain = monotony != null ? Math.round(last7.reduce((a, b) => a + b, 0) * monotony) : null;

  return { series, periods, current: series[series.length - 1] ?? null, weeklyJumps, monotony, strain, spikes, longRun };
}
