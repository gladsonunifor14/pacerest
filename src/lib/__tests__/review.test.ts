// Testes da revisão dos cálculos (literatura 2023–2025).
import { describe, expect, it } from 'vitest';
import type { Activity, DailyMetric } from '../types';
import { calibrateRpe, effectiveRpe, rpeFromHrr } from '../analytics/sport';
import { analyzeLoad, estimateMaxHr, runSpikes } from '../analytics/load';
import { classifyDistribution } from '../analytics/training';
import { predictRaceSeconds, volumeAdjustment } from '../analytics/race';
import { bestEffortVdot, raceBasis, racePredictions } from '../analytics/home';
import { analyzeRecovery } from '../analytics/recovery';
import { forecastVo2 } from '../analytics/vo2';
import { addDays } from '../analytics/util';

const act = (p: Partial<Activity>): Activity => ({
  external_id: Math.random().toString(36), source: 'manual', start_time: '2026-11-20T09:00:00Z', sport: 'running',
  distance_m: null, duration_s: 3600, avg_hr: null, max_hr: null, elevation_gain_m: null, aerobic_te: null, anaerobic_te: null,
  training_load: null, vo2max: null, hr_zone_s: null, ...p,
});
const day = (d: string, p: Partial<DailyMetric>): DailyMetric => ({
  day: d, vo2max: null, hrv_night_ms: null, resting_hr: null, sleep_seconds: null, deep_sleep_seconds: null, rem_sleep_seconds: null,
  light_sleep_seconds: null, awake_seconds: null, sleep_score: null, spo2_avg: null, respiration_avg: null, stress_avg: null,
  body_battery_high: null, body_battery_low: null, ...p,
});
const asOf = '2026-12-01';
const at = (offset: number) => `${addDays(asOf, offset)}T07:00:00Z`;

describe('RPE estimado pela FC (ACSM + calibração pessoal)', () => {
  it('segue a tabela de intensidade do ACSM', () => {
    expect(rpeFromHrr(0.1)).toBe(1);
    expect(rpeFromHrr(0.5)).toBeCloseTo(4); // moderado
    expect(rpeFromHrr(0.75)).toBeCloseTo(6.5); // vigoroso
    expect(rpeFromHrr(0.95)).toBeCloseTo(9);
    expect(rpeFromHrr(1.2)).toBe(10);
  });
  it('calibra com os treinos que têm RPE informado e usa a calibração na estimativa', () => {
    // usuário que percebe esforço mais alto que a tabela: RPE = 2 + 8 × reserva
    const acts = Array.from({ length: 12 }, (_, i) => {
      const hrr = 0.3 + i * 0.05;
      return act({ avg_hr: Math.round(50 + hrr * 140), rpe: Math.round(2 + 8 * hrr), duration_s: 2400 });
    });
    const cal = calibrateRpe(acts, 190, 50)!;
    expect(cal.n).toBe(12);
    expect(cal.slope).toBeGreaterThan(6);
    const est = effectiveRpe(act({ avg_hr: 120 }), 190, 50, cal); // reserva 50%
    expect(est.estimated).toBe(true);
    expect(est.rpe).toBeGreaterThan(5.5);
  });
  it('sem treinos suficientes não calibra', () => {
    expect(calibrateRpe([act({ avg_hr: 150, rpe: 6 })], 190, 50)).toBeNull();
  });
});

describe('pico de distância por corrida (Frandsen 2025)', () => {
  const base = [-20, -15, -10, -5].map((o) => act({ start_time: at(o), distance_m: 10000 }));
  it('marca corrida > 110% da mais longa dos 30 dias anteriores, por faixa', () => {
    const { spikes, longRun } = runSpikes([...base, act({ start_time: at(-1), distance_m: 14000 })], asOf);
    expect(spikes).toHaveLength(1);
    expect(spikes[0]).toMatchObject({ km: 14, longestKm: 10, pct: 40, band: '30-100' });
    expect(longRun).toEqual({ longestKm: 14, capKm: 15.4 });
  });
  it('até +10% não é pico; sem histórico suficiente também não', () => {
    expect(runSpikes([...base, act({ start_time: at(-1), distance_m: 11000 })], asOf).spikes).toHaveLength(0);
    expect(runSpikes([act({ start_time: at(-3), distance_m: 5000 }), act({ start_time: at(-1), distance_m: 20000 })], asOf).spikes).toHaveLength(0);
  });
});

describe('ACWR desacoplado', () => {
  it('a crônica usada no ACWR não inclui a semana aguda', () => {
    // 60 dias estáveis (300 UA/dia) e depois 7 dias com o dobro
    const acts = Array.from({ length: 67 }, (_, i) => act({ start_time: at(i - 66), rpe: 5, duration_s: (i >= 60 ? 120 : 60) * 60 }));
    const l = analyzeLoad(acts, [], 190, asOf);
    const acwr = l.current!.acwr!;
    // acoplado ficaria ~1,5; desacoplado (crônica de 7 dias atrás = 300) fica ~1,7
    expect(acwr).toBeGreaterThan(1.6);
    expect(l.current!.risk).toBe('high');
  });
});

describe('distribuição de intensidade', () => {
  it('aceita polarizada e piramidal', () => {
    expect(classifyDistribution(80, 5, 15)).toBe('polarizada');
    expect(classifyDistribution(80, 13, 7)).toBe('piramidal');
    expect(classifyDistribution(55, 35, 10)).toBe('limiar');
    expect(classifyDistribution(60, 10, 30)).toBe('pouco leve');
  });
});

describe('previsão de provas', () => {
  it('correção de volume só na meia e maratona, maior com pouco volume', () => {
    expect(volumeAdjustment(10000, 20)).toBe(0);
    expect(volumeAdjustment(42195, 16)).toBeCloseTo(0.08);
    expect(volumeAdjustment(42195, 40)).toBeCloseTo(0.04);
    expect(volumeAdjustment(42195, 80)).toBe(0);
    expect(volumeAdjustment(21097.5, 16)).toBeCloseTo(0.04);
  });
  it('usa só esforços fortes e combina com o VO2máx do relógio', () => {
    const easy = act({ start_time: at(-10), distance_m: 10000, duration_s: 3300, avg_hr: 140 });
    const hard = act({ start_time: at(-5), distance_m: 10000, duration_s: predictRaceSeconds(46, 10000), avg_hr: 170 });
    expect(bestEffortVdot([easy], 190, asOf)).toBeNull();
    expect(bestEffortVdot([easy, hard], 190, asOf)!.vdot).toBeCloseTo(46, 0);
    const daily = [day(addDays(asOf, -2), { vo2max: 50 })];
    const b = raceBasis([easy, hard], daily, 190, asOf);
    expect(b.vdot).toBeCloseTo(48, 0);
  });
  it('maratona fica mais lenta com pouco volume e tem faixa provável', () => {
    const daily = Array.from({ length: 10 }, (_, i) => day(addDays(asOf, -i * 5), { vo2max: 50 }));
    const fc = forecastVo2([], daily, asOf);
    const low = racePredictions([act({ start_time: at(-3), distance_m: 8000, duration_s: 2880 })], daily, fc, asOf);
    const full = low.find((r) => r.key === 'full')!;
    expect(full.volumeAdjPct).toBeGreaterThan(7);
    expect(full.now!).toBeGreaterThan(predictRaceSeconds(50, 42195));
    expect(full.lo!).toBeLessThan(full.now!);
    expect(full.hi!).toBeGreaterThan(full.now!);
  });
});

describe('recuperação', () => {
  const days = (n: number, f: (i: number) => Partial<DailyMetric>) => Array.from({ length: n }, (_, i) => day(addDays(asOf, i - n + 1), f(i)));
  const emptyLoad = { series: [], periods: [], current: null, weeklyJumps: [], monotony: null, strain: null, spikes: [], longRun: null };
  it('estresse 40 da Garmin (faixa baixa) não é alerta; acima da base é', () => {
    const calm = analyzeRecovery(days(60, () => ({ stress_avg: 40, sleep_seconds: 8 * 3600 })), emptyLoad, asOf);
    expect(calm.verdict.reasons.join(' ')).not.toMatch(/Estresse/);
    const up = analyzeRecovery(days(60, (i) => ({ stress_avg: i >= 53 ? 45 : 30 + (i % 3), sleep_seconds: 8 * 3600 })), emptyLoad, asOf);
    expect(up.verdict.reasons.join(' ')).toMatch(/Estresse acima do seu normal/);
  });
  it('SpO2 vira aviso informativo, fora da pontuação', () => {
    const r = analyzeRecovery(days(60, (i) => ({ spo2_avg: i >= 53 ? 91 : 96 + (i % 2), sleep_seconds: 8 * 3600 })), emptyLoad, asOf);
    expect(r.notes.join(' ')).toMatch(/SpO2/);
    expect(r.verdict.reasons.join(' ')).not.toMatch(/SpO2/);
  });
  it('FC de repouso exige elevação persistente', () => {
    const spike1 = analyzeRecovery(days(60, (i) => ({ resting_hr: i === 59 ? 70 : 50 + (i % 2) })), emptyLoad, asOf);
    expect(spike1.verdict.reasons.join(' ')).not.toMatch(/bpm acima/);
    const sustained = analyzeRecovery(days(60, (i) => ({ resting_hr: i >= 54 ? 56 : 50 + (i % 2) })), emptyLoad, asOf);
    expect(sustained.verdict.reasons.join(' ')).toMatch(/bpm acima do normal/);
  });
  it('VFC em escala logarítmica devolve média geométrica em ms', () => {
    const r = analyzeRecovery(days(60, (i) => ({ hrv_night_ms: i % 2 ? 40 : 90 })), emptyLoad, asOf);
    expect(Math.abs(r.hrv!.mean - 60)).toBeLessThan(1.5); // ≈ √(40×90), não a média aritmética 65
  });
});

describe('FC máxima', () => {
  it('usa os últimos 12 meses e ignora valores implausíveis', () => {
    const old = Array.from({ length: 10 }, (_, i) => act({ start_time: at(-500 - i), max_hr: 200 }));
    const recent = Array.from({ length: 12 }, (_, i) => act({ start_time: at(-10 - i), max_hr: 180 + (i % 3) }));
    expect(estimateMaxHr([...old, ...recent, act({ start_time: at(-1), max_hr: 250 })], null, asOf)).toBe(182);
  });
});
