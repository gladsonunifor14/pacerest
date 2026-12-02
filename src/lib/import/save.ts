// Saneamento e gravação em lote no Supabase (respeita os CHECKs do banco para não perder o lote inteiro).
import type { MappedActivity, MappedDaily } from '../../../supabase/functions/_shared/garmin-map';
import { supabase } from '../supabase';
import type { DailyMetric } from '../types';

const within = (v: number | null | undefined, lo: number, hi: number) => (v != null && isFinite(v) && v >= lo && v <= hi ? v : null);
const int = (v: number | null) => (v == null ? null : Math.round(v));

export function sanitizeActivity(a: MappedActivity) {
  return {
    external_id: a.external_id.slice(0, 120),
    start_time: a.start_time,
    sport: a.sport.slice(0, 60),
    distance_m: within(a.distance_m, 0, 1_000_000),
    duration_s: within(a.duration_s, 0, 7 * 86400),
    avg_hr: int(within(a.avg_hr, 30, 250)),
    max_hr: int(within(a.max_hr, 30, 250)),
    elevation_gain_m: within(a.elevation_gain_m, -1000, 20000),
    aerobic_te: within(a.aerobic_te, 0, 5),
    anaerobic_te: within(a.anaerobic_te, 0, 5),
    training_load: within(a.training_load, 0, 5000),
    vo2max: within(a.vo2max, 10, 100),
    hr_zone_s: a.hr_zone_s && a.hr_zone_s.length === 5 ? a.hr_zone_s.map((x) => Math.max(0, Math.round(x || 0))) : null,
  };
}

export function sanitizeDaily(d: MappedDaily | DailyMetric) {
  return {
    day: d.day,
    vo2max: within(d.vo2max, 10, 100),
    hrv_night_ms: within(d.hrv_night_ms, 5, 300),
    resting_hr: int(within(d.resting_hr, 25, 130)),
    sleep_seconds: int(within(d.sleep_seconds, 0, 86400)),
    deep_sleep_seconds: int(within(d.deep_sleep_seconds, 0, 86400)),
    rem_sleep_seconds: int(within(d.rem_sleep_seconds, 0, 86400)),
    light_sleep_seconds: int(within(d.light_sleep_seconds, 0, 86400)),
    awake_seconds: int(within(d.awake_seconds, 0, 86400)),
    sleep_score: int(within(d.sleep_score, 0, 100)),
    spo2_avg: within(d.spo2_avg, 50, 100),
    respiration_avg: within(d.respiration_avg, 4, 60),
    stress_avg: int(within(d.stress_avg, 0, 100)),
    body_battery_high: int(within(d.body_battery_high, 0, 100)),
    body_battery_low: int(within(d.body_battery_low, 0, 100)),
  };
}

async function chunked<T>(rows: T[], size: number, fn: (chunk: T[]) => Promise<void>) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

export async function saveImport(
  userId: string,
  activities: (MappedActivity & { source: 'garmin_csv' | 'garmin_json' })[],
  daily: MappedDaily[],
  existingDaily: DailyMetric[],
  files: { name: string; kind: string; ok: number; skipped: number }[],
) {
  if (!supabase) throw new Error('Supabase não configurado');
  const actRows = activities.map((a) => ({ ...sanitizeActivity(a), source: a.source, user_id: userId }));
  await chunked(actRows, 500, async (c) => {
    const { error } = await supabase!.from('activities').upsert(c, { onConflict: 'user_id,external_id' });
    if (error) throw error;
  });

  // Mescla com o que já existe para não apagar colunas vindas de outro arquivo (ex.: sono + VFC no mesmo dia)
  const prev = new Map(existingDaily.map((d) => [d.day, d]));
  const merged = new Map<string, MappedDaily>();
  for (const d of daily) {
    const base = merged.get(d.day) ?? (prev.get(d.day) as MappedDaily | undefined) ?? { day: d.day };
    const next: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(d)) if (v != null) next[k] = v;
    merged.set(d.day, next as MappedDaily);
  }
  const dailyRows = [...merged.values()].map((d) => ({ ...sanitizeDaily(d), user_id: userId, source: 'import' }));
  await chunked(dailyRows, 500, async (c) => {
    const { error } = await supabase!.from('daily_metrics').upsert(c, { onConflict: 'user_id,day' });
    if (error) throw error;
  });

  if (files.length) {
    await supabase.from('imports').insert(files.map((f) => ({ user_id: userId, file_name: f.name.slice(0, 255), kind: f.kind, rows_ok: f.ok, rows_skipped: f.skipped })));
  }
  return { activities: actRows.length, days: dailyRows.length };
}
