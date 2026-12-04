// Gerador determinístico de dados de demonstração (180 dias), usado quando o Supabase
// não está configurado ou o usuário escolhe "ver demonstração".
import type { Activity, DailyMetric, Dataset } from './types';
import { addDays, toDay } from './analytics/util';

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function demoDataset(asOf = toDay(new Date())): Dataset {
  const r = rng(42);
  const n = (m: number, s: number) => m + (r() + r() + r() - 1.5) * s * 1.2;
  const activities: Activity[] = [];
  const daily: DailyMetric[] = [];
  const maxHr = 188;
  let vo2 = 47.2;
  const days = 180;
  const start = addDays(asOf, -days + 1);

  for (let i = 0; i < days; i++) {
    const day = addDays(start, i);
    const dow = new Date(day + 'T12:00:00').getDay();
    // pausa de 9 dias (viagem) ~ dia 70; bloco de choque ~ dias 150–160
    const inBreak = i >= 68 && i < 77;
    const shock = i >= 138 && i < 150;
    const progress = i / days;
    vo2 += inBreak ? -0.06 : 0.018 + (shock ? 0.01 : 0) + (r() - 0.5) * 0.02;

    let plan: { km: number; pace: number; hrPct: number; aer: number; ana: number; type: string } | null = null;
    if (!inBreak) {
      const basePace = 335 - progress * 18; // s/km
      if (dow === 2) plan = { km: 8 + r() * 2, pace: basePace - 40, hrPct: 0.86, aer: 3.8 + r() * 0.8, ana: 2 + r() * 1.2, type: 'running' };
      else if (dow === 4) plan = { km: 9 + r() * 2, pace: basePace - 20, hrPct: 0.8, aer: 3.3 + r() * 0.6, ana: 0.6 + r() * 0.6, type: 'running' };
      else if (dow === 0) plan = { km: 16 + progress * 6 + r() * 3, pace: basePace + 15, hrPct: 0.74, aer: 3.6 + r() * 0.6, ana: 0.2, type: 'running' };
      else if (dow === 1 || dow === 5) plan = { km: 6 + r() * 3, pace: basePace + 30, hrPct: 0.7 + r() * 0.06, aer: 2.3 + r() * 0.6, ana: 0.1, type: r() > 0.85 ? 'treadmill_running' : 'running' };
      else if (dow === 3 && r() > 0.5) plan = { km: 25 + r() * 15, pace: 130, hrPct: 0.68, aer: 2.4, ana: 0.2, type: 'cycling' };
      if (shock && dow !== 1) plan = { km: 12 + r() * 6, pace: basePace - 25, hrPct: 0.84 + r() * 0.04, aer: 4.2 + r() * 0.8, ana: 1.8 + r(), type: 'running' };
    }
    let acuteStress = 0;
    if (plan) {
      const dur = plan.km * plan.pace * (1 + (r() - 0.5) * 0.04);
      const avgHr = Math.round(maxHr * (plan.hrPct + (r() - 0.5) * 0.03));
      const zIdx = plan.hrPct >= 0.84 ? 3 : plan.hrPct >= 0.78 ? 2 : plan.hrPct >= 0.7 ? 1 : 0;
      const zones = [0, 0, 0, 0, 0];
      zones[zIdx] = dur * 0.55;
      zones[Math.max(0, zIdx - 1)] += dur * 0.25;
      zones[Math.min(4, zIdx + 1)] += dur * 0.15;
      zones[0] += dur * 0.05;
      const hrr = (avgHr - 52) / (maxHr - 52);
      activities.push({
        external_id: `demo-${day}`,
        source: 'manual',
        start_time: new Date(day + 'T06:30:00').toISOString(),
        sport: plan.type,
        distance_m: Math.round(plan.km * 1000),
        duration_s: Math.round(dur),
        avg_hr: avgHr,
        max_hr: Math.min(maxHr, Math.round(avgHr * 1.08)),
        elevation_gain_m: Math.round(plan.km * (5 + r() * 10)),
        aerobic_te: Math.min(5, Math.round(plan.aer * 10) / 10),
        anaerobic_te: Math.min(5, Math.round(plan.ana * 10) / 10),
        training_load: Math.round((dur / 60) * hrr * 0.64 * Math.exp(1.92 * hrr) * 1.05),
        vo2max: plan.type.includes('running') ? Math.round(vo2 * 10) / 10 : null,
        hr_zone_s: zones.map(Math.round),
        // ~70% dos treinos com RPE informado no relógio (o resto é estimado pela FC)
        rpe: r() < 0.7 ? Math.min(10, Math.max(1, Math.round(plan.hrPct * 11 - 2 + (r() - 0.5) * 2))) : null,
        rpe_source: null,
      });
      acuteStress = plan.hrPct > 0.8 ? 1 : 0.4;
    }
    // Multiesporte: musculação (seg/qui à noite) e natação (sábado)
    const extra = (type: string, min: number, hrPct: number, rpe: number | null, meters: number | null) => {
      const dur = min * 60 * (0.9 + r() * 0.2);
      activities.push({
        external_id: `demo-${type}-${day}`, source: 'manual', start_time: new Date(day + 'T19:00:00').toISOString(), sport: type,
        distance_m: meters, duration_s: Math.round(dur), avg_hr: Math.round(maxHr * hrPct), max_hr: Math.round(maxHr * (hrPct + 0.12)),
        elevation_gain_m: null, aerobic_te: 2 + r(), anaerobic_te: type === 'strength_training' ? 1.5 + r() : 0.3,
        training_load: null, vo2max: null, hr_zone_s: null, rpe, rpe_source: null,
      });
    };
    if (!inBreak && (dow === 1 || dow === 4) && r() > 0.15) extra('strength_training', 50, 0.58, r() < 0.8 ? 6 + Math.round(r() * 2) : null, null);
    if (!inBreak && dow === 6 && r() > 0.3) extra('lap_swimming', 45, 0.7, r() < 0.8 ? 5 : null, Math.round(1800 + r() * 700));
    const postShock = i >= 150 && i < 156 ? 0.8 : 0;
    const fatigue = (shock ? 1.6 : 0) + postShock + acuteStress * 0.5;
    const sleep = n(shock ? 6.6 : 7.3, 0.5) * 3600;
    daily.push({
      day,
      vo2max: i % 3 === 0 || plan ? Math.round(vo2 * 10) / 10 : null,
      hrv_night_ms: Math.round(n(62 - fatigue * 7 + progress * 3, 4)),
      resting_hr: Math.round(n(50 + fatigue * 3 - progress * 1.5, 1.2)),
      sleep_seconds: Math.round(sleep),
      deep_sleep_seconds: Math.round(sleep * n(0.17, 0.03)),
      rem_sleep_seconds: Math.round(sleep * n(0.22, 0.03)),
      light_sleep_seconds: Math.round(sleep * 0.55),
      awake_seconds: Math.round(n(1500, 400)),
      sleep_score: Math.round(Math.min(98, n(78 - fatigue * 8, 6))),
      spo2_avg: Math.round(n(96.2, 0.8) * 10) / 10,
      respiration_avg: Math.round(n(14.2 + fatigue * 0.6, 0.4) * 10) / 10,
      stress_avg: Math.round(n(27 + fatigue * 9, 4)),
      body_battery_high: Math.round(Math.min(100, n(88 - fatigue * 14, 5))),
      body_battery_low: Math.round(Math.max(5, n(22 - fatigue * 6, 4))),
    });
  }
  return { activities, daily, maxHr: null };
}
