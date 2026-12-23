import { describe, expect, it } from 'vitest';
import { analyze } from '../analytics';
import { demoDataset } from '../demo';
import { toBrasiliaDays, widgetSummary } from '../widget/summary';

const asOf = '2026-12-05';

describe('resumo do widget', () => {
  it('usa os mesmos números do app', () => {
    const ds = demoDataset(asOf);
    const a = analyze(ds, asOf);
    const s = widgetSummary(ds, asOf);
    expect(s.verdict.level).toBe(a.recovery.verdict.level);
    expect(s.longRunKm).toBe(a.load.longRun?.capKm ?? null);
    expect(s.load7).toHaveLength(7);
    expect(s.load7[6].day).toBe(asOf);
    expect(s.load7.map((x) => x.load)).toEqual(a.load.series.slice(-7).map((p) => p.load));
    expect(s.races.map((r) => [r.key, r.seconds, r.deltaS])).toEqual(a.races.map((r) => [r.key, r.now, r.deltaS]));
    expect(s.races).toHaveLength(5);
    expect(s.index).toBeGreaterThanOrEqual(0);
    expect(s.index).toBeLessThanOrEqual(100);
  });

  it('sem dados devolve vazio, sem inventar valores', () => {
    const s = widgetSummary({ activities: [], daily: [], maxHr: null }, asOf);
    expect(s).toMatchObject({ index: null, hrv: null, rhr: null, sleepMin: null, longRunKm: null, races: [], verdict: { level: 'unknown' } });
    expect(s.load7.every((x) => x.load === 0)).toBe(true);
  });

  it('não mostra como atual uma noite de mais de 2 dias atrás', () => {
    const ds = demoDataset(asOf);
    const s = widgetSummary({ ...ds, daily: ds.daily.filter((d) => d.day < '2026-12-03') }, asOf);
    expect(s).toMatchObject({ index: null, hrv: null, rhr: null, sleepMin: null });
  });

  it('treino às 22h de Brasília conta no próprio dia, não no seguinte', () => {
    const ds = demoDataset(asOf);
    const late = { ...ds.activities[0], start_time: '2026-12-06T01:00:00Z' };
    expect(toBrasiliaDays({ ...ds, activities: [late] }).activities[0].start_time).toBe('2026-12-05T22:00:00.000Z');
  });
});
