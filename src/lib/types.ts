export interface Activity {
  external_id: string;
  source: 'garmin_api' | 'garmin_csv' | 'garmin_json' | 'manual';
  start_time: string; // ISO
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
  hr_zone_s: number[] | null; // Z1..Z5 em segundos
  rpe?: number | null; // esforço percebido 1–10 (escala CR10)
  rpe_source?: 'garmin' | 'manual' | null;
}

export interface DailyMetric {
  day: string; // YYYY-MM-DD
  vo2max: number | null;
  hrv_night_ms: number | null;
  resting_hr: number | null;
  sleep_seconds: number | null;
  deep_sleep_seconds: number | null;
  rem_sleep_seconds: number | null;
  light_sleep_seconds: number | null;
  awake_seconds: number | null;
  sleep_score: number | null;
  spo2_avg: number | null;
  respiration_avg: number | null;
  stress_avg: number | null;
  body_battery_high: number | null;
  body_battery_low: number | null;
}

export interface Profile {
  id: string;
  full_name: string;
  phone_whatsapp: string;
  theme: ThemePref;
  max_hr: number | null;
  created_at: string;
  report_email?: boolean;
  onboarding_completed_at?: string | null;
  seen_tips?: string[];
}

export type ThemePref = 'light' | 'dark' | 'system';

export interface Dataset {
  activities: Activity[];
  daily: DailyMetric[];
  maxHr: number | null;
}

export const emptyDaily = (day: string): DailyMetric => ({
  day,
  vo2max: null,
  hrv_night_ms: null,
  resting_hr: null,
  sleep_seconds: null,
  deep_sleep_seconds: null,
  rem_sleep_seconds: null,
  light_sleep_seconds: null,
  awake_seconds: null,
  sleep_score: null,
  spo2_avg: null,
  respiration_avg: null,
  stress_avg: null,
  body_battery_high: null,
  body_battery_low: null,
});
