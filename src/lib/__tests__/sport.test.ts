import { describe, expect, it } from 'vitest';
import { effectiveRpe, sessionLoad, sportCategory, sportsSummary, weeklyLoadBySport } from '../analytics/sport';
import type { Activity } from '../types';

const act = (p: Partial<Activity>): Activity => ({
  external_id: Math.random().toString(36), source: 'manual', start_time: '2026-11-20T09:00:00Z', sport: 'running',
  distance_m: null, duration_s: 3600, avg_hr: null, max_hr: null, elevation_gain_m: null, aerobic_te: null, anaerobic_te: null,
  training_load: null, vo2max: null, hr_zone_s: null, ...p,
});

describe('multiesporte', () => {
  it('classifica os tipos da Garmin e do CSV', () => {
    expect(['running', 'treadmill_running', 'trail_running'].map(sportCategory)).toEqual(['run', 'run', 'run']);
    expect(['cycling', 'road_biking', 'indoor_cycling', 'mountain_biking', 'virtual_ride'].map(sportCategory)).toEqual(Array(5).fill('bike'));
    expect(['lap_swimming', 'open_water_swimming', 'swimming'].map(sportCategory)).toEqual(Array(3).fill('swim'));
    expect(['strength_training', 'hiit'].map(sportCategory)).toEqual(['strength', 'strength']);
    expect(sportCategory('yoga')).toBe('other');
  });
  it('carga = RPE × minutos (session RPE)', () => {
    expect(sessionLoad(act({ rpe: 7, duration_s: 3000 }), 190, 50)).toBe(350); // 7 × 50 min
  });
  it('RPE informado tem prioridade; sem ele, estima pela reserva de FC', () => {
    expect(effectiveRpe(act({ rpe: 4, avg_hr: 180 }), 190, 50)).toEqual({ rpe: 4, estimated: false });
    const easy = effectiveRpe(act({ avg_hr: 120 }), 190, 50); // reserva 50%
    const hard = effectiveRpe(act({ avg_hr: 172 }), 190, 50); // reserva 87%
    expect(easy.estimated).toBe(true);
    expect(easy.rpe).toBeGreaterThanOrEqual(3); expect(easy.rpe).toBeLessThanOrEqual(4);
    expect(hard.rpe).toBeGreaterThanOrEqual(7); expect(hard.rpe).toBeLessThanOrEqual(8); // ACSM: 87% da reserva ≈ vigoroso alto
    expect(effectiveRpe(act({ sport: 'strength_training' }), 190, 50)).toEqual({ rpe: 6, estimated: true }); // sem FC: padrão do esporte
  });
  it('resumo por esporte com ritmo/velocidade no formato de cada um', () => {
    const acts = [
      act({ sport: 'running', distance_m: 10000, duration_s: 3000, rpe: 6 }),
      act({ sport: 'lap_swimming', distance_m: 2000, duration_s: 2400, rpe: 5 }),
      act({ sport: 'cycling', distance_m: 60000, duration_s: 7200 }),
      act({ sport: 'strength_training', duration_s: 3000, rpe: 7 }),
    ];
    const s = sportsSummary(acts, '2026-11-30', 190, 50);
    const by = Object.fromEntries(s.map((x) => [x.key, x]));
    expect(by.run.pace).toBe(300); // 5:00 /km
    expect(by.swim.pace).toBe(120); // 2:00 /100 m
    expect(by.bike.pace).toBe(30); // 30 km/h
    expect(by.strength.load).toBe(350);
    expect(by.bike.avgRpe).toBeNull(); // RPE estimado não entra na média do informado
    expect(s.reduce((n, x) => n + x.loadShare, 0)).toBeGreaterThanOrEqual(99);
  });
  it('carga semanal de segunda a domingo, por esporte', () => {
    const w = weeklyLoadBySport([act({ start_time: '2026-11-23T10:00:00Z', rpe: 5 }), act({ sport: 'cycling', start_time: '2026-11-29T10:00:00Z', rpe: 4 })], '2026-11-30', 190, 50, 2);
    expect(w.map((x) => x.weekStart)).toEqual(['2026-11-23', '2026-11-30']);
    expect(w[0]).toMatchObject({ run: 300, bike: 240, total: 540 });
  });
});
