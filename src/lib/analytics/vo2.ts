// Previsão de VO2máx para os próximos 30 dias.
// Modelo = combinação ponderada (por R²) de:
//   (T) tendência linear do VO2máx no tempo (OLS, 60 dias) com intervalo de predição de 95%;
//   (E) regressão VO2máx ~ eficiência aeróbia (velocidade/FC) semanal, com a eficiência projetada pela sua tendência.
// A inclinação final é amortecida (limite fisiológico) e o intervalo considera a incerteza dos dois modelos.
import type { Activity, DailyMetric } from '../types.ts';
import { addDays, clamp, daysBetween, isRun, linearFit, mean, pearson, round, toDay } from './util.ts';

export interface Vo2Point {
  day: string;
  actual: number | null;
  forecast: number | null;
  band: [number, number] | null;
}

export interface Vo2Forecast {
  points: Vo2Point[];
  current: number | null;
  in30: number | null;
  delta30: number | null; // previsto - atual
  slopePerWeek: number | null;
  r2Trend: number | null;
  corr: { pace: number | null; hr: number | null; efficiency: number | null };
  efficiencyTrendPct: number | null; // variação da eficiência (60d) em %
  confidence: 'alta' | 'média' | 'baixa';
  note: string | null;
}

/** VO2máx por dia, combinando métricas diárias e valores das atividades. */
export function vo2Observations(activities: Activity[], daily: DailyMetric[]): Map<string, number> {
  const obs = new Map<string, number>();
  for (const a of activities) if (a.vo2max) obs.set(toDay(a.start_time), a.vo2max);
  for (const d of daily) if (d.vo2max) obs.set(d.day, d.vo2max);
  return obs;
}

/** VO2máx na data (último valor conhecido até ela). */
export function vo2At(obs: Map<string, number>, day: string): number | null {
  let best: string | null = null;
  for (const k of obs.keys()) if (k <= day && (best == null || k > best)) best = k;
  return best ? obs.get(best)! : null;
}

interface Week { vo2: number; pace: number; hr: number; ef: number; mid: number }

function weeklyRunStats(activities: Activity[], obs: Map<string, number>, asOf: string, weeks: number): Week[] {
  const out: Week[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const end = addDays(asOf, -7 * w);
    const start = addDays(end, -6);
    const runs = activities.filter((a) => {
      const d = toDay(a.start_time);
      return d >= start && d <= end && isRun(a.sport) && a.avg_hr && a.distance_m && a.duration_s && a.distance_m > 1500;
    });
    const vo2 = vo2At(obs, end);
    if (!runs.length || vo2 == null) continue;
    const dist = runs.reduce((s, a) => s + a.distance_m!, 0);
    const dur = runs.reduce((s, a) => s + a.duration_s!, 0);
    const hr = runs.reduce((s, a) => s + a.avg_hr! * a.duration_s!, 0) / dur;
    const speed = dist / (dur / 60); // m/min
    out.push({ vo2, pace: dur / (dist / 1000), hr, ef: speed / hr, mid: -7 * w - 3 });
  }
  return out;
}

export function forecastVo2(activities: Activity[], daily: DailyMetric[], asOf: string, horizon = 30): Vo2Forecast {
  const obs = vo2Observations(activities, daily);
  const historyStart = addDays(asOf, -60);
  const recent = [...obs.entries()].filter(([d]) => d >= historyStart && d <= asOf).sort(([a], [b]) => a.localeCompare(b));
  const current = vo2At(obs, asOf);

  const weeks = weeklyRunStats(activities, obs, asOf, 16);
  const corr = {
    pace: pearson(weeks.map((w) => w.vo2), weeks.map((w) => w.pace)),
    hr: pearson(weeks.map((w) => w.vo2), weeks.map((w) => w.hr)),
    efficiency: pearson(weeks.map((w) => w.vo2), weeks.map((w) => w.ef)),
  };

  const empty: Vo2Forecast = {
    points: [], current, in30: null, delta30: null, slopePerWeek: null, r2Trend: null, corr,
    efficiencyTrendPct: null, confidence: 'baixa', note: null,
  };
  if (recent.length < 5 || current == null) {
    return { ...empty, note: 'Dados de VO2máx insuficientes nos últimos 60 dias (mínimo de 5 registros).' };
  }

  // (T) tendência temporal
  const xs = recent.map(([d]) => daysBetween(asOf, d));
  const ys = recent.map(([, v]) => v);
  const trend = linearFit(xs, ys)!;

  // (E) VO2 ~ eficiência, com eficiência projetada
  let effSlopePerDay: number | null = null;
  let efficiencyTrendPct: number | null = null;
  let r2Eff = 0;
  const recentWeeks = weeks.filter((w) => w.mid >= -63);
  if (weeks.length >= 5 && recentWeeks.length >= 4) {
    const vo2OnEf = linearFit(weeks.map((w) => w.ef), weeks.map((w) => w.vo2));
    const efTrend = linearFit(recentWeeks.map((w) => w.mid), recentWeeks.map((w) => w.ef));
    if (vo2OnEf && efTrend && vo2OnEf.slope > 0) {
      effSlopePerDay = vo2OnEf.slope * efTrend.slope; // dVO2/dt = dVO2/dEF * dEF/dt
      r2Eff = Math.max(0, vo2OnEf.r2);
      const efNow = mean(recentWeeks.slice(-2).map((w) => w.ef))!;
      efficiencyTrendPct = round(((efTrend.slope * 60) / efNow) * 100, 1);
    }
  }

  const wT = Math.max(0.05, trend.r2);
  const wE = effSlopePerDay == null ? 0 : Math.max(0.05, r2Eff);
  let slope = (trend.slope * wT + (effSlopePerDay ?? 0) * wE) / (wT + wE);
  // amortecimento: variações > ~0,05 ml/kg/min/dia (1,5/mês) são raras fora de retorno de lesão
  slope = clamp(slope, -0.05, 0.05);

  // ancora no nível atual suavizado (média dos 3 últimos registros) para evitar saltos
  const anchor = mean(ys.slice(-3))!;
  const points: Vo2Point[] = [];
  for (const [d, v] of recent) points.push({ day: d, actual: v, forecast: null, band: null });
  // ponto de ligação
  points.push({ day: asOf, actual: points.at(-1)?.day === asOf ? current : null, forecast: round(anchor, 1), band: [round(anchor, 1), round(anchor, 1)] });
  for (let k = 1; k <= horizon; k++) {
    const f = anchor + slope * k;
    // incerteza: intervalo de predição da tendência + discordância entre modelos
    const disagreement = effSlopePerDay == null ? 0 : Math.abs(trend.slope - effSlopePerDay) * k;
    const hw = Math.min(4, trend.predictionHalfWidth(k) * 0.6 + disagreement / 2);
    points.push({ day: addDays(asOf, k), actual: null, forecast: round(f, 1), band: [round(f - hw, 1), round(f + hw, 1)] });
  }
  const dedup = new Map<string, Vo2Point>();
  for (const p of points) dedup.set(p.day, { ...dedup.get(p.day), ...p, actual: p.actual ?? dedup.get(p.day)?.actual ?? null });

  const in30 = round(anchor + slope * horizon, 1);
  const confidence = recent.length >= 15 && trend.r2 > 0.4 ? 'alta' : recent.length >= 8 ? 'média' : 'baixa';
  return {
    points: [...dedup.values()].sort((a, b) => a.day.localeCompare(b.day)),
    current,
    in30,
    delta30: round(in30 - current, 1),
    slopePerWeek: round(slope * 7, 2),
    r2Trend: round(trend.r2, 2),
    corr: {
      pace: corr.pace == null ? null : round(corr.pace, 2),
      hr: corr.hr == null ? null : round(corr.hr, 2),
      efficiency: corr.efficiency == null ? null : round(corr.efficiency, 2),
    },
    efficiencyTrendPct,
    confidence,
    note: null,
  };
}
