// Zonas de FC, efeito de treino e evolução de ritmo.
import type { Activity } from '../types.ts';
import { addDays, isRun, mean, median, monthKey, monthLabel, round, toDay } from './util.ts';

export const ZONES = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'] as const;
/** limites inferiores em % da FCmáx */
const ZONE_FLOOR = [0.5, 0.6, 0.7, 0.8, 0.9];

export interface ZoneRow {
  label: string;
  hint?: string;
  minutes: number;
  pct: [number, number, number, number, number];
  estimated: boolean;
}

function zoneIndex(hr: number, maxHr: number): number {
  const p = hr / maxHr;
  let z = 0;
  ZONE_FLOOR.forEach((f, i) => { if (p >= f) z = i; });
  return z;
}

/** Segundos por zona de uma atividade (usa dado real; senão estima a partir da FC média). */
export function activityZones(a: Activity, maxHr: number): { s: number[]; estimated: boolean } {
  if (a.hr_zone_s && a.hr_zone_s.length === 5 && a.hr_zone_s.some((x) => x > 0)) return { s: a.hr_zone_s, estimated: false };
  const dur = a.duration_s ?? 0;
  const s = [0, 0, 0, 0, 0];
  if (!a.avg_hr || !dur) return { s, estimated: true };
  const z = zoneIndex(a.avg_hr, maxHr);
  s[z] += dur * 0.6;
  s[Math.max(0, z - 1)] += dur * 0.2;
  s[Math.min(4, z + 1)] += dur * 0.2;
  return { s, estimated: true };
}

function rowFrom(label: string, acts: Activity[], maxHr: number, hint?: string): ZoneRow {
  const tot = [0, 0, 0, 0, 0];
  let estimated = false;
  for (const a of acts) {
    const { s, estimated: e } = activityZones(a, maxHr);
    s.forEach((v, i) => (tot[i] += v));
    estimated ||= e;
  }
  const sum = tot.reduce((a, b) => a + b, 0);
  const pct = tot.map((v) => (sum ? round((v / sum) * 100, 0) : 0)) as ZoneRow['pct'];
  return { label, hint, minutes: Math.round(sum / 60), pct, estimated };
}

export interface RunClassification { easy: Activity[]; long: Activity[]; longThresholdKm: number }

export function classifyRuns(runs: Activity[], maxHr: number): RunClassification {
  const dists = runs.map((r) => (r.distance_m ?? 0) / 1000).filter((x) => x > 0);
  const longThresholdKm = Math.max(12, round((median(dists) ?? 8) * 1.5, 1));
  const long = runs.filter((r) => (r.distance_m ?? 0) / 1000 >= longThresholdKm);
  const easy = runs.filter(
    (r) => !long.includes(r) && r.avg_hr != null && r.avg_hr / maxHr < 0.78 && (r.aerobic_te ?? 0) < 3.5 && (r.anaerobic_te ?? 0) < 1.5,
  );
  return { easy, long, longThresholdKm };
}

export interface ZoneAnalysis {
  monthly: ZoneRow[];
  last30: ZoneRow;
  easy: ZoneRow;
  long: ZoneRow;
  target: ZoneRow;
  lowPct30: number; // Z1+Z2
  greyPct30: number; // Z3
  highPct30: number; // Z4+Z5
  insights: string[];
}

export const POLARIZED_TARGET: ZoneRow = {
  label: 'Alvo polarizado', hint: '≈80% leve · ≈5% moderado · ≈15% intenso', minutes: 0, pct: [30, 50, 5, 10, 5], estimated: false,
};

export function analyzeZones(activities: Activity[], maxHr: number, asOf: string): ZoneAnalysis {
  const runs = activities.filter((a) => isRun(a.sport));
  const since90 = addDays(asOf, -90);
  const since30 = addDays(asOf, -30);
  const months = new Map<string, Activity[]>();
  for (const r of runs) {
    const m = monthKey(toDay(r.start_time));
    if (toDay(r.start_time) >= addDays(asOf, -180)) months.set(m, [...(months.get(m) ?? []), r]);
  }
  const monthly = [...months.keys()].sort().map((m) => rowFrom(monthLabel(m), months.get(m)!, maxHr));
  const last30Runs = runs.filter((r) => toDay(r.start_time) > since30);
  const last30 = rowFrom('Últimos 30 dias', last30Runs, maxHr);
  const cls = classifyRuns(runs.filter((r) => toDay(r.start_time) > since90), maxHr);
  const easy = rowFrom('Treinos leves', cls.easy, maxHr, '90 dias');
  const long = rowFrom('Treinos longos', cls.long, maxHr, `≥ ${cls.longThresholdKm} km · 90 dias`);

  const lowPct30 = last30.pct[0] + last30.pct[1];
  const greyPct30 = last30.pct[2];
  const highPct30 = last30.pct[3] + last30.pct[4];
  const insights: string[] = [];
  if (last30.minutes === 0) insights.push('Sem corridas com FC nos últimos 30 dias.');
  else {
    if (lowPct30 < 70) insights.push(`Apenas ${lowPct30}% do tempo em Z1–Z2 (alvo ≈80%). Desacelere os treinos leves para construir base aeróbia sem acumular fadiga.`);
    else insights.push(`${lowPct30}% do tempo em Z1–Z2: boa base aeróbia.`);
    if (greyPct30 > 15) insights.push(`${greyPct30}% em Z3 ("zona cinzenta"): intensidade alta demais para ser leve e baixa demais para gerar estímulo de VO2máx. Polarize: mais leve nos dias fáceis, mais forte nos intervalados.`);
    if (highPct30 < 8) insights.push(`Só ${highPct30}% em Z4–Z5. Inclua 1 sessão intervalada por semana para estimular o VO2máx.`);
    else if (highPct30 > 25) insights.push(`${highPct30}% em Z4–Z5 é muito estímulo intenso; risco de fadiga acumulada.`);
  }
  if (easy.minutes && easy.pct[0] + easy.pct[1] < 75) insights.push('Seus treinos "leves" estão fortes demais (menos de 75% em Z1–Z2).');
  if (cls.long.length === 0) insights.push(`Nenhum treino longo (≥ ${cls.longThresholdKm} km) em 90 dias.`);
  if (last30.estimated && last30.minutes) insights.push('Parte das zonas foi estimada a partir da FC média (sem tempo-em-zona no arquivo).');

  return { monthly, last30, easy, long, target: POLARIZED_TARGET, lowPct30, greyPct30, highPct30, insights };
}

// ─────────────── Efeito de treino ───────────────
export interface TePoint { day: string; aerobic: number | null; anaerobic: number | null; name: string; km: number }

export interface TeAnalysis {
  points: TePoint[];
  buckets: { label: string; aerobic: number; anaerobic: number }[];
  hasData: boolean;
  vo2Sessions30: number; // sessões com TE aeróbico >= 4 ou anaeróbico >= 2 nos últimos 30 dias
  suggestions: string[];
}

const TE_BUCKETS = [
  { label: 'Nenhum (<1)', lo: 0, hi: 1 },
  { label: 'Recuperação (1–1,9)', lo: 1, hi: 2 },
  { label: 'Manutenção (2–2,9)', lo: 2, hi: 3 },
  { label: 'Melhora (3–3,9)', lo: 3, hi: 4 },
  { label: 'Grande melhora (4–4,9)', lo: 4, hi: 5 },
  { label: 'Sobrecarga (5)', lo: 5, hi: 5.01 },
];

export function analyzeTrainingEffect(activities: Activity[], asOf: string, vo2Delta: number | null): TeAnalysis {
  const since = addDays(asOf, -60);
  const recent = activities.filter((a) => toDay(a.start_time) > since).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const points = recent
    .filter((a) => a.aerobic_te != null || a.anaerobic_te != null)
    .map((a) => ({ day: toDay(a.start_time), aerobic: a.aerobic_te, anaerobic: a.anaerobic_te, name: a.sport, km: round((a.distance_m ?? 0) / 1000, 1) }));
  const buckets = TE_BUCKETS.map((b) => ({
    label: b.label,
    aerobic: points.filter((p) => p.aerobic != null && p.aerobic >= b.lo && p.aerobic < b.hi).length,
    anaerobic: points.filter((p) => p.anaerobic != null && p.anaerobic >= b.lo && p.anaerobic < b.hi).length,
  }));
  const last30 = points.filter((p) => p.day > addDays(asOf, -30));
  const vo2Sessions30 = last30.filter((p) => (p.aerobic ?? 0) >= 4 || (p.anaerobic ?? 0) >= 2).length;
  const improving = last30.filter((p) => (p.aerobic ?? 0) >= 3).length;
  const anaerobicQuality = last30.filter((p) => (p.anaerobic ?? 0) >= 2).length;
  const overreach = last30.filter((p) => (p.aerobic ?? 0) >= 5).length;
  const avgAer = mean(last30.map((p) => p.aerobic ?? 0));

  const suggestions: string[] = [];
  if (!points.length) {
    suggestions.push('O arquivo importado não tem Efeito de Treino (TE). Exporte as atividades do Garmin Connect incluindo as colunas "TE aeróbico" e "TE anaeróbico".');
  } else {
    if (vo2Sessions30 < 4) suggestions.push(`Apenas ${vo2Sessions30} sessão(ões) com estímulo de VO2máx em 30 dias. Faça 1–2 por semana: 5×3 min em Z5 (rec. 2–3 min trote) ou 6×800 m no ritmo de 5 km.`);
    if (anaerobicQuality === 0) suggestions.push('Nenhum treino com TE anaeróbico ≥ 2. Acrescente tiros curtos (8–10×200 m forte ou subidas de 30–45 s) para melhorar potência e economia de corrida.');
    if (improving < 6) suggestions.push('Poucos treinos com TE aeróbico ≥ 3. Inclua um tempo run semanal (20–30 min em Z3 alto/Z4) e um longão progressivo.');
    if (overreach > 2) suggestions.push(`${overreach} treinos com TE 5 (sobrecarga) no mês: espace-os com 48–72 h de treinos leves.`);
    if (avgAer != null && avgAer > 3.3) suggestions.push('A média de TE aeróbico está alta: muitos treinos "médios". Faça os dias fáceis realmente fáceis (TE ≤ 2,5) para absorver os estímulos.');
    if (vo2Delta != null && vo2Delta <= 0) suggestions.push('O VO2máx está estagnado: varie o estímulo por 4–6 semanas (bloco de intervalados longos 4×4 min a 90–95% FCmáx, protocolo norueguês).');
    suggestions.push('Mantenha ~80% do volume em baixa intensidade: o VO2máx também sobe com volume aeróbio consistente.');
  }
  return { points, buckets, hasData: points.length > 0, vo2Sessions30, suggestions };
}

// ─────────────── Evolução de ritmo (diária, mensal, anual) ───────────────
export type PaceGranularity = 'day' | 'month' | 'year';

export interface PacePoint {
  key: string; // YYYY-MM-DD, YYYY-MM ou YYYY
  label: string;
  km: number;
  runs: number;
  pace: number | null; // s/km médio (ponderado pela distância)
  aerobicPace: number | null; // s/km em corridas Z2 (FC 60–75% da máx.)
  hr: number | null;
  efficiency: number | null; // m/min por bpm
}

/** Compatibilidade: série mensal. */
export type PaceMonth = PacePoint & { month: string };

const PACE_WINDOW: Record<PaceGranularity, { days: number | null; minRuns: number }> = {
  day: { days: null, minRuns: 1 }, // cada dia com corrida, todo o histórico importado
  month: { days: 366, minRuns: 3 }, // meses com menos de 3 corridas distorcem a média
  year: { days: null, minRuns: 3 }, // todo o histórico carregado
};

function aggregatePace(key: string, label: string, rs: Activity[], maxHr: number): PacePoint {
  const dist = rs.reduce((s, a) => s + a.distance_m!, 0);
  const dur = rs.reduce((s, a) => s + a.duration_s!, 0);
  const withHr = rs.filter((a) => a.avg_hr);
  const hrDur = withHr.reduce((s, a) => s + a.duration_s!, 0);
  const hr = hrDur ? withHr.reduce((s, a) => s + a.avg_hr! * a.duration_s!, 0) / hrDur : null;
  const aer = withHr.filter((a) => a.avg_hr! / maxHr >= 0.6 && a.avg_hr! / maxHr < 0.75);
  const aerDist = aer.reduce((s, a) => s + a.distance_m!, 0);
  const aerDur = aer.reduce((s, a) => s + a.duration_s!, 0);
  const hrDist = withHr.reduce((s, a) => s + a.distance_m!, 0);
  return {
    key, label,
    km: round(dist / 1000, dist < 100_000 ? 1 : 0),
    runs: rs.length,
    pace: round(dur / (dist / 1000), 0),
    aerobicPace: aerDist > 0 ? round(aerDur / (aerDist / 1000), 0) : null,
    hr: hr ? round(hr, 0) : null,
    efficiency: hr && hrDur ? round(hrDist / (hrDur / 60) / hr, 3) : null,
  };
}

export function analyzePaceSeries(activities: Activity[], maxHr: number, asOf: string, gran: PaceGranularity): PacePoint[] {
  const { days, minRuns } = PACE_WINDOW[gran];
  const since = days == null ? '0000-00-00' : addDays(asOf, -days);
  const keyOf = (d: string) => (gran === 'day' ? d : gran === 'month' ? monthKey(d) : d.slice(0, 4));
  const labelOf = (k: string) => (gran === 'day' ? `${k.slice(8, 10)}/${k.slice(5, 7)}` : gran === 'month' ? monthLabel(k) : k);
  const by = new Map<string, Activity[]>();
  for (const r of activities) {
    const d = toDay(r.start_time);
    if (!isRun(r.sport) || d < since || d > asOf || !r.distance_m || !r.duration_s || r.distance_m <= 1000) continue;
    const k = keyOf(d);
    by.set(k, [...(by.get(k) ?? []), r]);
  }
  return [...by.keys()].sort().filter((k) => by.get(k)!.length >= minRuns).map((k) => aggregatePace(k, labelOf(k), by.get(k)!, maxHr));
}

/** Série mensal (usada pela análise geral). */
export function analyzePace(activities: Activity[], maxHr: number, asOf: string): PaceMonth[] {
  return analyzePaceSeries(activities, maxHr, asOf, 'month').map((p) => ({ ...p, month: p.key }));
}
