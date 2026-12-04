// Classificação multiesporte e carga por esforço percebido (session RPE, Foster 2001).
import type { Activity } from '../types.ts';
import { addDays, round, toDay } from './util.ts';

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
 * RPE efetivo da atividade: o informado (relógio ou app) ou uma estimativa pela FC.
 * Estimativa: reserva de FC (Karvonen) mapeada linearmente na escala CR10
 * (≈35% da reserva = 1, ≈90% = 10). Sem FC, usa um padrão por esporte.
 */
export function effectiveRpe(a: Activity, maxHr: number, restHr: number): { rpe: number; estimated: boolean } {
  if (a.rpe != null && a.rpe >= 1 && a.rpe <= 10) return { rpe: a.rpe, estimated: false };
  if (a.avg_hr && maxHr > restHr) {
    const hrr = (a.avg_hr - restHr) / (maxHr - restHr);
    const rpe = Math.min(10, Math.max(1, Math.round((1 + (9 * (hrr - 0.35)) / 0.55) * 10) / 10));
    return { rpe, estimated: true };
  }
  return { rpe: DEFAULT_RPE[sportCategory(a.sport)], estimated: true };
}

/** Carga da sessão em unidades arbitrárias (UA): RPE × duração em minutos. */
export function sessionLoad(a: Activity, maxHr: number, restHr: number): number {
  return effectiveRpe(a, maxHr, restHr).rpe * ((a.duration_s ?? 0) / 60);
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

export function sportsSummary(activities: Activity[], asOf: string, maxHr: number, restHr: number, days = 30): SportSummary[] {
  const from = addDays(asOf, -days), prevFrom = addDays(asOf, -2 * days);
  const cur = activities.filter((a) => inWindow(a, from, asOf));
  const prev = activities.filter((a) => inWindow(a, prevFrom, from));
  const totalLoad = cur.reduce((s, a) => s + sessionLoad(a, maxHr, restHr), 0);
  return SPORTS.map(({ key, label }) => {
    const acts = cur.filter((a) => sportCategory(a.sport) === key);
    const p = prev.filter((a) => sportCategory(a.sport) === key);
    const minutes = acts.reduce((s, a) => s + (a.duration_s ?? 0) / 60, 0);
    const meters = acts.reduce((s, a) => s + (a.distance_m ?? 0), 0);
    const withDist = acts.filter((a) => (a.distance_m ?? 0) > 0 && (a.duration_s ?? 0) > 0);
    const dm = withDist.reduce((s, a) => s + a.distance_m!, 0), ds = withDist.reduce((s, a) => s + a.duration_s!, 0);
    const pace = !dm ? null : key === 'run' ? ds / (dm / 1000) : key === 'swim' ? ds / (dm / 100) : key === 'bike' ? (dm / 1000) / (ds / 3600) : null;
    const known = acts.filter((a) => a.rpe != null);
    const load = acts.reduce((s, a) => s + sessionLoad(a, maxHr, restHr), 0);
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
        load: Math.round(p.reduce((s, a) => s + sessionLoad(a, maxHr, restHr), 0)),
      },
    };
  }).filter((s) => s.sessions > 0 || s.prev.sessions > 0);
}

export interface WeekSportLoad { weekStart: string; label: string; total: number; run: number; bike: number; swim: number; strength: number; other: number }

/** Carga semanal (segunda a domingo) por esporte nas últimas `weeks` semanas. */
export function weeklyLoadBySport(activities: Activity[], asOf: string, maxHr: number, restHr: number, weeks = 8): WeekSportLoad[] {
  const d = new Date(asOf + 'T12:00:00');
  const monday = addDays(asOf, -((d.getDay() + 6) % 7));
  const out: WeekSportLoad[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = addDays(monday, -7 * w), end = addDays(start, 6);
    const row: WeekSportLoad = { weekStart: start, label: `${start.slice(8, 10)}/${start.slice(5, 7)}`, total: 0, run: 0, bike: 0, swim: 0, strength: 0, other: 0 };
    for (const a of activities) {
      const day = toDay(a.start_time);
      if (day < start || day > end) continue;
      const l = sessionLoad(a, maxHr, restHr);
      row[sportCategory(a.sport)] += l;
      row.total += l;
    }
    for (const k of ['total', 'run', 'bike', 'swim', 'strength', 'other'] as const) row[k] = Math.round(row[k]);
    out.push(row);
  }
  return out;
}

/** Atividades recentes para registrar/corrigir o RPE (mais recentes primeiro). */
export function recentForRpe(activities: Activity[], asOf: string, maxHr: number, restHr: number, days = 14) {
  const from = addDays(asOf, -days);
  return activities
    .filter((a) => toDay(a.start_time) > from && toDay(a.start_time) <= asOf)
    .sort((a, b) => b.start_time.localeCompare(a.start_time))
    .map((a) => ({ a, cat: sportCategory(a.sport), ...effectiveRpe(a, maxHr, restHr), load: Math.round(sessionLoad(a, maxHr, restHr)) }));
}
