// Classificação multiesporte e carga por esforço percebido (session RPE, Foster 2001).
import type { Activity } from '../types.ts';
import { addDays, clamp, linearFit, round, toDay } from './util.ts';

export type SportCategory = 'run' | 'bike' | 'swim' | 'strength' | 'other';

export const SPORTS: { key: SportCategory; label: string; color: string }[] = [
  { key: 'run', label: 'Corrida', color: 'var(--s2)' },
  { key: 'bike', label: 'Ciclismo', color: 'var(--s1)' },
  { key: 'swim', label: 'Natação', color: 'var(--s3)' },
  { key: 'strength', label: 'Musculação', color: 'var(--s4)' },
  { key: 'other', label: 'Outros', color: 'var(--text-3)' },
];
export const sportLabel = (c: SportCategory) => SPORTS.find((s) => s.key === c)!.label;

/** Tipos de atividade da Garmin (typeKey) e do CSV agrupados em 5 categorias. */
export function sportCategory(sport: string): SportCategory {
  const s = sport.toLowerCase();
  if (/run|corrida|trail|treadmill|esteira|track/.test(s)) return 'run';
  if (/swim|nata|piscina/.test(s)) return 'swim';
  if (/cycl|bik|ride|ciclis|pedal|spin|gravel|velodrome/.test(s)) return 'bike';
  if (/strength|muscula|weight|forca|crossfit|hiit|functional|calisthen|bootcamp/.test(s)) return 'strength';
  return 'other';
}

/** RPE padrão quando não há RPE nem frequência cardíaca. */
const DEFAULT_RPE: Record<SportCategory, number> = { run: 5, bike: 4, swim: 5, strength: 6, other: 4 };

/**
 * Reserva de FC (Karvonen) → escala CR10, pela tabela de intensidade do ACSM (Garber et al., 2011):
 * < 30% muito leve, 30–39% leve, 40–59% moderado (CR10 ≈ 3–4), 60–89% vigoroso (≈ 5–7), ≥ 90% quase máximo (≥ 8).
 */
const HRR_ANCHORS: [number, number][] = [[0.2, 1], [0.3, 2], [0.4, 3], [0.6, 5], [0.9, 8], [1.0, 10]];

export function rpeFromHrr(hrr: number): number {
  const a = HRR_ANCHORS;
  if (hrr <= a[0][0]) return a[0][1];
  for (let i = 1; i < a.length; i++) {
    const [x0, y0] = a[i - 1], [x1, y1] = a[i];
    if (hrr <= x1) return y0 + ((hrr - x0) / (x1 - x0)) * (y1 - y0);
  }
  return a[a.length - 1][1];
}

/** Calibração pessoal: regressão RPE informado ~ reserva de FC nos seus próprios treinos. */
export interface RpeCalibration { slope: number; intercept: number; n: number; r2: number }

export const RPE_CALIBRATION_MIN = 10;

const hrrOf = (a: Activity, maxHr: number, restHr: number) =>
  a.avg_hr && maxHr > restHr ? (a.avg_hr - restHr) / (maxHr - restHr) : null;

/**
 * Ajusta RPE = a + b × reserva de FC com os treinos que têm RPE informado e FC (≥ 10 treinos de ≥ 10 min).
 * Só é usada se a relação for positiva e minimamente consistente (R² ≥ 0,15); senão vale a tabela do ACSM.
 */
export function calibrateRpe(activities: Activity[], maxHr: number, restHr: number): RpeCalibration | null {
  const pts = activities
    .filter((a) => a.rpe != null && a.rpe >= 1 && a.rpe <= 10 && (a.duration_s ?? 0) >= 600)
    .map((a) => ({ x: hrrOf(a, maxHr, restHr), y: a.rpe! }))
    .filter((p): p is { x: number; y: number } => p.x != null && p.x > 0 && p.x < 1.1);
  if (pts.length < RPE_CALIBRATION_MIN) return null;
  const fit = linearFit(pts.map((p) => p.x), pts.map((p) => p.y));
  if (!fit || fit.slope <= 0 || fit.r2 < 0.15) return null;
  return { slope: fit.slope, intercept: fit.intercept, n: fit.n, r2: round(fit.r2, 2) };
}

/**
 * RPE efetivo da atividade: o informado (relógio ou app) ou uma estimativa pela FC média —
 * calibrada com os seus treinos quando houver dados suficientes, senão pela tabela do ACSM.
 * Sem FC, usa um padrão por esporte. Obs.: em treinos intervalados a FC média subestima o esforço.
 */
export function effectiveRpe(a: Activity, maxHr: number, restHr: number, cal: RpeCalibration | null = null): { rpe: number; estimated: boolean } {
  if (a.rpe != null && a.rpe >= 1 && a.rpe <= 10) return { rpe: a.rpe, estimated: false };
  const hrr = hrrOf(a, maxHr, restHr);
  if (hrr != null) {
    const raw = cal ? cal.intercept + cal.slope * hrr : rpeFromHrr(hrr);
    return { rpe: Math.round(clamp(raw, 1, 10) * 10) / 10, estimated: true };
  }
  return { rpe: DEFAULT_RPE[sportCategory(a.sport)], estimated: true };
}

/** Carga da sessão em unidades arbitrárias (UA): RPE × duração em minutos. */
export function sessionLoad(a: Activity, maxHr: number, restHr: number, cal: RpeCalibration | null = null): number {
  return effectiveRpe(a, maxHr, restHr, cal).rpe * ((a.duration_s ?? 0) / 60);
}

/** Rótulos da escala de esforço percebido como o relógio Garmin mostra (1 = muito leve, 10 = máximo). */
export const RPE_SCALE = [
  '', 'Muito leve', 'Leve', 'Leve', 'Moderado', 'Moderado',
  'Moderado', 'Difícil', 'Difícil', 'Muito difícil', 'Máximo',
];

// ─────────────── Resumo multiesporte ───────────────

export interface SportSummary {
  key: SportCategory;
  label: string;
  sessions: number;
  minutes: number;
  km: number;
  load: number;
  loadShare: number; // % da carga total no período
  avgRpe: number | null; // média do RPE informado (não estimado)
  rpeKnown: number; // sessões com RPE informado
  /** corrida: s/km; natação: s/100 m; ciclismo: km/h */
  pace: number | null;
  prev: { sessions: number; minutes: number; load: number };
}

function inWindow(a: Activity, from: string, to: string) {
  const d = toDay(a.start_time);
  return d > from && d <= to;
}

export function sportsSummary(activities: Activity[], asOf: string, maxHr: number, restHr: number, days = 30, cal: RpeCalibration | null = null): SportSummary[] {
  const from = addDays(asOf, -days), prevFrom = addDays(asOf, -2 * days);
  const cur = activities.filter((a) => inWindow(a, from, asOf));
  const prev = activities.filter((a) => inWindow(a, prevFrom, from));
  const totalLoad = cur.reduce((s, a) => s + sessionLoad(a, maxHr, restHr, cal), 0);
  return SPORTS.map(({ key, label }) => {
    const acts = cur.filter((a) => sportCategory(a.sport) === key);
    const p = prev.filter((a) => sportCategory(a.sport) === key);
    const minutes = acts.reduce((s, a) => s + (a.duration_s ?? 0) / 60, 0);
    const meters = acts.reduce((s, a) => s + (a.distance_m ?? 0), 0);
    const withDist = acts.filter((a) => (a.distance_m ?? 0) > 0 && (a.duration_s ?? 0) > 0);
    const dm = withDist.reduce((s, a) => s + a.distance_m!, 0), ds = withDist.reduce((s, a) => s + a.duration_s!, 0);
    const pace = !dm ? null : key === 'run' ? ds / (dm / 1000) : key === 'swim' ? ds / (dm / 100) : key === 'bike' ? (dm / 1000) / (ds / 3600) : null;
    const known = acts.filter((a) => a.rpe != null);
    const load = acts.reduce((s, a) => s + sessionLoad(a, maxHr, restHr, cal), 0);
    return {
      key, label,
      sessions: acts.length,
      minutes: Math.round(minutes),
      km: round(meters / 1000, 1),
      load: Math.round(load),
      loadShare: totalLoad ? Math.round((load / totalLoad) * 100) : 0,
      avgRpe: known.length ? round(known.reduce((s, a) => s + a.rpe!, 0) / known.length, 1) : null,
      rpeKnown: known.length,
      pace: pace == null ? null : round(pace, key === 'bike' ? 1 : 0),
      prev: {
        sessions: p.length,
        minutes: Math.round(p.reduce((s, a) => s + (a.duration_s ?? 0) / 60, 0)),
        load: Math.round(p.reduce((s, a) => s + sessionLoad(a, maxHr, restHr, cal), 0)),
      },
    };
  }).filter((s) => s.sessions > 0 || s.prev.sessions > 0);
}

export interface WeekSportLoad { weekStart: string; label: string; total: number; run: number; bike: number; swim: number; strength: number; other: number }

/** Carga semanal (segunda a domingo) por esporte nas últimas `weeks` semanas. */
export function weeklyLoadBySport(activities: Activity[], asOf: string, maxHr: number, restHr: number, weeks = 8, cal: RpeCalibration | null = null): WeekSportLoad[] {
  const d = new Date(asOf + 'T12:00:00');
  const monday = addDays(asOf, -((d.getDay() + 6) % 7));
  const out: WeekSportLoad[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = addDays(monday, -7 * w), end = addDays(start, 6);
    const row: WeekSportLoad = { weekStart: start, label: `${start.slice(8, 10)}/${start.slice(5, 7)}`, total: 0, run: 0, bike: 0, swim: 0, strength: 0, other: 0 };
    for (const a of activities) {
      const day = toDay(a.start_time);
      if (day < start || day > end) continue;
      const l = sessionLoad(a, maxHr, restHr, cal);
      row[sportCategory(a.sport)] += l;
      row.total += l;
    }
    for (const k of ['total', 'run', 'bike', 'swim', 'strength', 'other'] as const) row[k] = Math.round(row[k]);
    out.push(row);
  }
  return out;
}

/** Atividades recentes para registrar/corrigir o RPE (mais recentes primeiro). */
export function recentForRpe(activities: Activity[], asOf: string, maxHr: number, restHr: number, days = 14, cal: RpeCalibration | null = null) {
  const from = addDays(asOf, -days);
  return activities
    .filter((a) => toDay(a.start_time) > from && toDay(a.start_time) <= asOf)
    .sort((a, b) => b.start_time.localeCompare(a.start_time))
    .map((a) => ({ a, cat: sportCategory(a.sport), ...effectiveRpe(a, maxHr, restHr, cal), load: Math.round(sessionLoad(a, maxHr, restHr, cal)) }));
}
