import { describe, expect, it } from 'vitest';
import { predictRaceSeconds, vdotFromPerformance, formatDuration } from '../analytics/race';
import { analyze } from '../analytics';
import { demoDataset } from '../demo';
import { classifyAcwr } from '../analytics/load';
import { linearFit } from '../analytics/util';
import { parseCsv, parseDuration, parseNum } from '../import/csv';
import { extractGarmin } from '../../../supabase/functions/_shared/garmin-map';

describe('VDOT (Daniels)', () => {
  it('reproduz a tabela de Daniels (VDOT 50 ≈ 5k 19:57, maratona ≈ 3:10:49)', () => {
    expect(Math.abs(predictRaceSeconds(50, 5000) - (19 * 60 + 57))).toBeLessThan(10);
    expect(Math.abs(predictRaceSeconds(50, 42195) - (3 * 3600 + 10 * 60 + 49))).toBeLessThan(120);
  });
  it('é inverso de vdotFromPerformance', () => {
    const t = predictRaceSeconds(55, 10000);
    expect(vdotFromPerformance(10000, t)).toBeCloseTo(55, 1);
  });
  it('formata durações', () => {
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(1197)).toBe('19:57');
  });
});

describe('estatística', () => {
  it('ajuste linear exato', () => {
    const f = linearFit([0, 1, 2, 3], [1, 3, 5, 7])!;
    expect(f.slope).toBeCloseTo(2);
    expect(f.intercept).toBeCloseTo(1);
    expect(f.r2).toBeCloseTo(1);
  });
  it('classifica ACWR', () => {
    expect(classifyAcwr(1.6)).toBe('high');
    expect(classifyAcwr(1.4)).toBe('caution');
    expect(classifyAcwr(1.0)).toBe('optimal');
    expect(classifyAcwr(0.5)).toBe('low');
    expect(classifyAcwr(null)).toBe('unknown');
  });
});

describe('análise completa com dados de demonstração', () => {
  const asOf = '2026-12-01';
  const a = analyze(demoDataset(asOf), asOf);
  it('gera previsão de VO2 para 30 dias', () => {
    expect(a.vo2.in30).not.toBeNull();
    expect(a.vo2.points.filter((p) => p.forecast != null).length).toBe(31);
    expect(Math.abs(a.vo2.delta30!)).toBeLessThanOrEqual(1.6);
  });
  it('detecta o bloco de choque como período de risco e a pausa de treino', () => {
    expect(a.load.periods.length).toBeGreaterThan(0);
    expect(a.recos.some((r) => r.kind === 'pausa')).toBe(true);
  });
  it('previsões de prova são crescentes com a distância', () => {
    const t = a.races.map((r) => r.now!);
    for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
  });
  it('zonas somam ~100%', () => {
    const s = a.zones.last30.pct.reduce((x, y) => x + y, 0);
    expect(s).toBeGreaterThanOrEqual(98);
    expect(s).toBeLessThanOrEqual(102);
  });
  it('recuperação gera veredito', () => {
    expect(['good', 'caution', 'bad']).toContain(a.recovery.verdict.level);
  });
});

describe('importação', () => {
  it('números PT/EN', () => {
    expect(parseNum('10,5', true)).toBe(10.5);
    expect(parseNum('1.234,5', true)).toBe(1234.5);
    expect(parseNum('1,234.5', false)).toBe(1234.5);
    expect(parseNum('--', false)).toBeNull();
  });
  it('durações', () => {
    expect(parseDuration('1:02:03')).toBe(3723);
    expect(parseDuration('45:12.5')).toBe(2712.5);
  });
  it('CSV de atividades do Garmin em português', async () => {
    const csv = 'Tipo de atividade,Data,Título,Distância,Tempo,FC Média,FC máxima,TE aeróbico\n' +
      'Corrida,2026-11-20 06:30:00,Fortaleza Corrida,"10,02",00:52:10,148,171,"3,4"\n' +
      'Corrida em esteira,2026-11-21 07:00:00,Esteira,"5,00",00:27:00,140,160,"2,5"\n';
    const r = await parseCsv(csv);
    expect(r.kind).toBe('activities');
    expect(r.activities).toHaveLength(2);
    expect(r.activities[0].distance_m).toBe(10020);
    expect(r.activities[0].duration_s).toBe(3130);
    expect(r.activities[0].aerobic_te).toBe(3.4);
    expect(r.activities[1].sport).toBe('treadmill_running');
  });
  it('CSV de atividades do Garmin em inglês', async () => {
    const csv = 'Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR,Aerobic TE\n' +
      'Running,2026-11-20 06:30:00,false,Run,10.02,"1,234",00:52:10,148,171,3.4\n';
    const r = await parseCsv(csv);
    expect(r.activities[0].distance_m).toBe(10020);
  });
  it('CSV de métricas diárias (modelo)', async () => {
    const r = await parseCsv('date,hrv_ms,resting_hr,sleep_hours\n2026-11-30,64,49,7.5\n');
    expect(r.kind).toBe('daily');
    expect(r.daily[0]).toMatchObject({ day: '2026-11-30', hrv_night_ms: 64, resting_hr: 49, sleep_seconds: 27000 });
  });
  it('JSON do export Garmin (atividades em cm/ms + sono + UDS)', () => {
    const json = [
      { summarizedActivitiesExport: [{ activityId: 1, activityType: 'running', startTimeGmt: Date.UTC(2026, 10, 20, 9), distance: 1000000, duration: 3000000, avgHr: 150, aerobicTrainingEffect: 3.2, vO2MaxValue: 52 }] },
      { calendarDate: '2026-11-20', deepSleepSeconds: 5000, lightSleepSeconds: 15000, remSleepSeconds: 6000, sleepScores: { overallScore: 80 } },
      { calendarDate: '2026-11-20', restingHeartRate: 48, allDayStress: { aggregatorList: [{ type: 'TOTAL', averageStressLevel: 25 }] },
        bodyBattery: { bodyBatteryStatList: [{ bodyBatteryStatType: 'HIGHEST', statsValue: 90 }, { bodyBatteryStatType: 'LOWEST', statsValue: 15 }] } },
    ];
    const r = extractGarmin(json);
    expect(r.activities[0]).toMatchObject({ distance_m: 10000, duration_s: 3000, avg_hr: 150, vo2max: 52 });
    expect(r.daily[0]).toMatchObject({ day: '2026-11-20', sleep_seconds: 26000, sleep_score: 80, resting_hr: 48, stress_avg: 25, body_battery_high: 90, body_battery_low: 15 });
  });
  it('payload da Garmin Health API', () => {
    const r = extractGarmin({ activities: [{ summaryId: 'x1', activityType: 'RUNNING', startTimeInSeconds: 1763629200, durationInSeconds: 3000, distanceInMeters: 10000, averageHeartRateInBeatsPerMinute: 150 }],
      hrv: [{ calendarDate: '2026-11-20', lastNightAvg: 61 }] });
    expect(r.activities[0]).toMatchObject({ distance_m: 10000, duration_s: 3000, sport: 'running' });
    expect(r.daily[0].hrv_night_ms).toBe(61);
  });
});

import { analyzePaceSeries } from '../analytics/training';
import type { Activity } from '../types';

describe('evolução do ritmo (diária, mensal, anual)', () => {
  const run = (day: string, km: number, paceS: number, hr = 140, sport = 'running'): Activity => ({
    external_id: day + km, source: 'manual', start_time: `${day}T09:00:00Z`, sport, distance_m: km * 1000, duration_s: km * paceS,
    avg_hr: hr, max_hr: null, elevation_gain_m: null, aerobic_te: null, anaerobic_te: null, training_load: null, vo2max: null, hr_zone_s: null,
  });
  const acts = [
    run('2025-03-02', 10, 330), run('2025-03-09', 10, 330), run('2025-04-06', 10, 330),
    run('2026-11-02', 10, 300), run('2026-11-02', 5, 360), run('2026-11-10', 10, 300), run('2026-11-20', 10, 300),
    run('2026-11-21', 8, 0, 140, 'strength_training'), run('2026-11-22', 0.5, 300),
  ];
  it('diário: um ponto por dia com corrida em todo o histórico, ritmo ponderado pela distância', () => {
    const d = analyzePaceSeries(acts, 190, '2026-12-01', 'day');
    // ignora musculação e corrida < 1 km; inclui os dias de 2025 (todo o histórico importado)
    expect(d.map((p) => p.key)).toEqual(['2025-03-02', '2025-03-09', '2025-04-06', '2026-11-02', '2026-11-10', '2026-11-20']);
    const nov2 = d.find((p) => p.key === '2026-11-02')!;
    expect(nov2.pace).toBe(320); // (10×300 + 5×360) / 15 km
    expect(nov2.runs).toBe(2);
  });
  it('mensal: só meses com 3+ corridas, último ano', () => {
    expect(analyzePaceSeries(acts, 190, '2026-12-01', 'month').map((p) => p.key)).toEqual(['2026-11']);
  });
  it('anual: todo o histórico, anos com 3+ corridas', () => {
    const y = analyzePaceSeries(acts, 190, '2026-12-01', 'year');
    expect(y.map((p) => [p.label, p.pace])).toEqual([['2025', 330], ['2026', 309]]);
  });
});
