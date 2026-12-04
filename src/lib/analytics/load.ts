// Carga de treino: diária, aguda (7d), crônica (28d) e relação aguda:crônica (ACWR).
import type { Activity, DailyMetric } from '../types.ts';
import { addDays, dayRange, mean, median, round, toDay } from './util.ts';
import { sessionLoad } from './sport.ts';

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

export interface LoadAnalysis {
  series: LoadPoint[];
  periods: RiskPeriod[];
  current: LoadPoint | null;
  weeklyJumps: { weekStart: string; pct: number }[];
  monotony: number | null; // Foster (últimos 7 dias)
}

/**
 * Carga de uma atividade = esforço percebido × duração (session RPE de Foster), em UA.
 * Vale para todos os esportes; sem RPE informado, o RPE é estimado pela FC (ver sport.ts).
 * A "carga de treino" da Garmin não é usada: a Personal API não a fornece e misturar
 * escalas diferentes distorceria a relação aguda:crônica.
 */
export function activityLoad(a: Activity, maxHr: number, restHr: number): number {
  return sessionLoad(a, maxHr, restHr);
}

export function classifyAcwr(acwr: number | null): RiskLevel {
  if (acwr == null) return 'unknown';
  if (acwr > 1.5) return 'high';
  if (acwr > 1.3) return 'caution';
  if (acwr >= 0.8) return 'optimal';
  return 'low';
}

export function estimateMaxHr(activities: Activity[], profileMax: number | null): number {
  if (profileMax) return profileMax;
  const maxes = activities.map((a) => a.max_hr ?? 0).filter((x) => x > 0).sort((a, b) => b - a);
  // percentil alto (evita picos de artefato do sensor)
  if (maxes.length >= 5) return maxes[Math.floor(maxes.length * 0.02)];
  return maxes[0] ?? 190;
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
): LoadAnalysis {
  const restHr = estimateRestHr(daily);
  const byDay = new Map<string, number>();
  for (const a of activities) {
    const d = toDay(a.start_time);
    byDay.set(d, (byDay.get(d) ?? 0) + activityLoad(a, maxHr, restHr));
  }
  const firstDay = [...byDay.keys()].sort()[0];
  if (!firstDay) return { series: [], periods: [], current: null, weeklyJumps: [], monotony: null };

  // EWMA começa no primeiro dia com dado, para "aquecer" a carga crônica
  const start = firstDay < addDays(asOf, -windowDays - 60) ? addDays(asOf, -windowDays - 60) : firstDay;
  const la = 2 / (7 + 1);
  const lc = 2 / (28 + 1);
  let acute = 0;
  let chronic = 0;
  const all: LoadPoint[] = [];
  dayRange(start, asOf).forEach((day, i) => {
    const load = byDay.get(day) ?? 0;
    acute = la * load + (1 - la) * acute;
    chronic = lc * load + (1 - lc) * chronic;
    // ACWR só é confiável após ~3 semanas de histórico e com base crônica mínima
    const acwr = i >= 21 && chronic > 20 ? acute / chronic : null; // base crônica mínima (UA/dia)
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

  // Saltos de volume semana a semana (>30%)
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

  return { series, periods, current: series[series.length - 1] ?? null, weeklyJumps, monotony };
}
