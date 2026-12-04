import { describe, expect, it } from 'vitest';
import { DailyAccumulator, dateWindows, gmtToIso, mapPersonalActivity } from '../../../supabase/functions/_shared/garmin-personal-map.ts';

describe('Garmin Personal API — atividades (SummarizedActivityDTO)', () => {
  const dto = {
    activityId: 18234567890, activityName: 'Fortaleza Corrida', startTimeLocal: '2026-11-20 06:30:00', startTimeGMT: '2026-11-20 09:30:00',
    activityType: { typeId: 1, typeKey: 'running', parentTypeId: 17 },
    distance: 10020.5, duration: 3130.2, elevationGain: 42, averageHR: 148.6, maxHR: 171,
    aerobicTrainingEffect: 3.43, anaerobicTrainingEffect: 1.2, activityTrainingLoad: 142.7, vO2MaxValue: 52,
    hrTimeInZone_1: 120.4, hrTimeInZone_2: 900, hrTimeInZone_3: 1500, hrTimeInZone_4: 600, hrTimeInZone_5: 10,
  };
  it('mapeia unidades e campos da especificação', () => {
    expect(mapPersonalActivity(dto)).toEqual({
      external_id: 'garmin-18234567890', start_time: '2026-11-20T09:30:00.000Z', sport: 'running',
      distance_m: 10020.5, duration_s: 3130.2, avg_hr: 149, max_hr: 171, elevation_gain_m: 42,
      aerobic_te: 3.4, anaerobic_te: 1.2, training_load: 142.7, vo2max: 52, hr_zone_s: [120, 900, 1500, 600, 10],
    });
  });
  it('usa o mesmo external_id do export JSON (evita duplicar)', () => {
    expect(mapPersonalActivity(dto)!.external_id).toBe('garmin-18234567890');
  });
  it('ignora registros sem id ou data', () => {
    expect(mapPersonalActivity({ ...dto, activityId: undefined })).toBeNull();
    expect(mapPersonalActivity({ ...dto, startTimeGMT: 'ontem' })).toBeNull();
  });
  it('sem zonas -> null; FC fora da faixa -> null', () => {
    const a = mapPersonalActivity({ ...dto, hrTimeInZone_1: 0, hrTimeInZone_2: 0, hrTimeInZone_3: 0, hrTimeInZone_4: 0, hrTimeInZone_5: 0, averageHR: 0 })!;
    expect(a.hr_zone_s).toBeNull();
    expect(a.avg_hr).toBeNull();
  });
  it('converte data GMT', () => expect(gmtToIso('2026-01-02 03:04:05')).toBe('2026-01-02T03:04:05.000Z'));
});

describe('Garmin Personal API — métricas diárias', () => {
  it('combina resumo diário, sono, VFC e VO2máx; valores noturnos têm prioridade', () => {
    const acc = new DailyAccumulator();
    acc.addDailySummaries({ data: [{ calendarDate: '2026-11-20', heartRate: { restingValue: 48 }, stress: { avgLevel: 26 }, bodyBattery: { maxValue: 91, minValue: 18 }, respiration: { avgValue: 16 }, pulseOx: { avgValue: 95 } },
      { calendarDate: '2026-11-21', stress: { avgLevel: -1 }, heartRate: { restingValue: 49 } }] });
    acc.addSleep([{ calendarDate: '2026-11-20', sleepTimeSeconds: 26000, deepSleepSeconds: 5000, lightSleepSeconds: 15000, remSleepSeconds: 6000, awakeSleepSeconds: 900, averageSpO2Value: 96.24, averageRespirationValue: 14.06, sleepScores: { overall: { value: 81, qualifierKey: 'GOOD' } } }]);
    acc.addHrv({ hrvSummaries: [{ calendarDate: '2026-11-20', lastNightAvg: 63, weeklyAvg: 60, status: 'BALANCED' }], userProfilePk: 1 });
    acc.addMaxMet([{ generic: { calendarDate: '2026-11-20', vo2MaxPreciseValue: 52.36, vo2MaxValue: 52 }, cycling: null }]);
    const rows = acc.rows();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      day: '2026-11-20', resting_hr: 48, stress_avg: 26, body_battery_high: 91, body_battery_low: 18,
      respiration_avg: 14.1, spo2_avg: 96.2, sleep_seconds: 26000, deep_sleep_seconds: 5000, light_sleep_seconds: 15000,
      rem_sleep_seconds: 6000, awake_seconds: 900, sleep_score: 81, hrv_night_ms: 63, vo2max: 52.4,
    });
    expect(rows[1]).toEqual({ day: '2026-11-21', resting_hr: 49 }); // estresse -1 = sem dado
  });
  it('tolera respostas vazias/nulas (204/404)', () => {
    const acc = new DailyAccumulator();
    acc.addDailySummaries(null); acc.addSleep(null); acc.addHrv(null); acc.addMaxMet(null);
    expect(acc.rows()).toEqual([]);
  });
  it('divide intervalos respeitando o limite por chamada', () => {
    expect(dateWindows('2026-01-01', '2026-03-01', 31)).toEqual([['2026-01-01', '2026-01-31'], ['2026-02-01', '2026-03-01']]);
    expect(dateWindows('2026-01-01', '2026-01-01', 28)).toEqual([['2026-01-01', '2026-01-01']]);
    expect(dateWindows('2025-12-02', '2026-12-02', 31)).toHaveLength(12);
  });
});

import { parseJsonBody, parseTokenResponse } from '../../../supabase/functions/_shared/garmin-personal-map.ts';

describe('Garmin Personal API — token e corpo das respostas', () => {
  const jwt = 'eyJhbGciOiJSUzI1NiJ9.eyJleHAiOjE3OTk5OTk5OTl9.c2lnbmF0dXJl';
  it('lê o JWT em texto puro, como o cliente oficial (com quebra de linha)', () => {
    expect(parseTokenResponse(`${jwt}\n`)).toBe(jwt);
  });
  it('aceita JSON ou string entre aspas por robustez', () => {
    expect(parseTokenResponse(JSON.stringify({ access_token: jwt }))).toBe(jwt);
    expect(parseTokenResponse(`"${jwt}"`)).toBe(jwt);
  });
  it('rejeita respostas que não são JWT', () => {
    expect(parseTokenResponse('')).toBeNull();
    expect(parseTokenResponse('<html>erro</html>')).toBeNull();
    expect(parseTokenResponse('{"message":"x"}')).toBeNull();
  });
  it('corpo vazio = null; JSON inválido = undefined', () => {
    expect(parseJsonBody('')).toBeNull();
    expect(parseJsonBody('[]')).toEqual([]);
    expect(parseJsonBody('<html>')).toBeUndefined();
  });
});

import { extractDetailTrainingLoad, groupForUpsert } from '../../../supabase/functions/_shared/garmin-personal-map.ts';

describe('Garmin Personal API — carga de treino oficial (detalhe da atividade)', () => {
  it('lê summaryDTO.activityTrainingLoad (ActivitySummaryDTO)', () => {
    expect(extractDetailTrainingLoad({ activityId: 1, summaryDTO: { activityTrainingLoad: 142.66, aerobicTrainingEffect: 3.4 } })).toBe(142.7);
  });
  it('sem carga, fora da faixa ou resposta vazia -> null', () => {
    expect(extractDetailTrainingLoad({ summaryDTO: {} })).toBeNull();
    expect(extractDetailTrainingLoad({ summaryDTO: { activityTrainingLoad: -1 } })).toBeNull();
    expect(extractDetailTrainingLoad(null)).toBeNull();
    expect(extractDetailTrainingLoad({ activityTrainingLoad: 50 })).toBeNull(); // precisa estar em summaryDTO
  });
  it('upsert não leva campos nulos (não apaga a carga já gravada)', () => {
    const groups = groupForUpsert([
      { external_id: 'a', training_load: null, vo2max: null, avg_hr: 150 },
      { external_id: 'b', training_load: 80, vo2max: null, avg_hr: 140 },
      { external_id: 'c', training_load: null, vo2max: null, avg_hr: 145 },
    ], ['training_load', 'vo2max']);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toEqual([{ external_id: 'a', avg_hr: 150 }, { external_id: 'c', avg_hr: 145 }]);
    expect(groups[1]).toEqual([{ external_id: 'b', training_load: 80, avg_hr: 140 }]);
    for (const g of groups) expect(new Set(g.map((r) => Object.keys(r).sort().join())).size).toBe(1);
  });
});

import { describeDetailShape } from '../../../supabase/functions/_shared/garmin-personal-map.ts';

describe('Garmin Personal API — diagnóstico de formato do detalhe', () => {
  it('lista só nomes de campos e caminhos com "load", nunca valores', () => {
    const d = { activityId: 9, summaryDTO: { distance: 10000, averageHR: 150 }, metadataDTO: { trainingLoadSource: 'X' }, splits: [{ intensityLoad: 33.3 }] };
    const s = describeDetailShape(d);
    expect(s.top).toEqual(['activityId', 'summaryDTO', 'metadataDTO', 'splits']);
    expect(s.summary).toEqual(['distance', 'averageHR']);
    expect(s.loadPaths).toEqual(['metadataDTO.trainingLoadSource:string', 'splits[0].intensityLoad:number']);
    expect(JSON.stringify(s)).not.toMatch(/10000|150|33\.3|"X"/);
  });
  it('tolera resposta vazia', () => {
    expect(describeDetailShape(null)).toEqual({ top: ['object'], summary: [], loadPaths: [] });
  });
});

import { extractDetailRpe } from '../../../supabase/functions/_shared/garmin-personal-map.ts';

describe('Garmin Personal API — RPE do relógio (directWorkoutRpe)', () => {
  it('converte a escala ×10 da Garmin para 1–10', () => {
    expect(extractDetailRpe({ summaryDTO: { directWorkoutRpe: 70 } })).toBe(7);
    expect(extractDetailRpe({ summaryDTO: { directWorkoutRpe: 100 } })).toBe(10);
    expect(extractDetailRpe({ summaryDTO: { directWorkoutRpe: 5 } })).toBe(5);
  });
  it('sem RPE ou valor inválido -> null', () => {
    expect(extractDetailRpe({ summaryDTO: {} })).toBeNull();
    expect(extractDetailRpe({ summaryDTO: { directWorkoutRpe: 0 } })).toBeNull();
    expect(extractDetailRpe({ summaryDTO: { directWorkoutRpe: 250 } })).toBeNull();
    expect(extractDetailRpe(null)).toBeNull();
  });
});
