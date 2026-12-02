// Tipos compartilhados dos mapeadores Garmin (app + Edge Functions).
export interface MappedActivity {
  external_id: string;
  start_time: string;
  sport: string;
  distance_m: number | null;
  duration_s: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  elevation_gain_m: number | null;
  aerobic_te: number | null;
  anaerobic_te: number | null;
  training_load: number | null;
  vo2max: number | null;
  hr_zone_s: number[] | null;
}

export type MappedDaily = { day: string } & Partial<{
  vo2max: number;
  hrv_night_ms: number;
  resting_hr: number;
  sleep_seconds: number;
  deep_sleep_seconds: number;
  rem_sleep_seconds: number;
  light_sleep_seconds: number;
  awake_seconds: number;
  sleep_score: number;
  spo2_avg: number;
  respiration_avg: number;
  stress_avg: number;
  body_battery_high: number;
  body_battery_low: number;
}>;
