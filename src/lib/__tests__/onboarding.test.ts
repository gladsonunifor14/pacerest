// Onboarding: glossário de métricas, ordem das explicações e "primeiro resultado".
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyze } from '../analytics';
import { demoDataset } from '../demo';
import { firstInsights } from '../firstValue';
import { METRICS, METRIC_IDS } from '../metrics-info';
import { firstUnseen } from '../onboarding';

const EMPTY = { activities: [], daily: [], maxHr: null };

describe('glossário de métricas', () => {
  it('toda métrica explica o que é, como calcula e como ler', () => {
    for (const id of METRIC_IDS) {
      const m = METRICS[id];
      expect(m.title.length, id).toBeGreaterThan(2);
      for (const k of ['what', 'how', 'read'] as const) expect(m[k].length, `${id}.${k}`).toBeGreaterThan(30);
    }
  });

  it('toda explicação é usada em alguma tela e toda tela usa ids válidos', () => {
    const files = ['pages', 'components'].flatMap((d) => readdirSync(join(__dirname, '..', '..', d)).map((f) => join(__dirname, '..', '..', d, f)));
    const src = files.filter((f) => /\.tsx$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
    const used = new Set([...src.matchAll(/info="(\w+)"|useMetricTip\('(\w+)'\)/g)].map((m) => m[1] ?? m[2]));
    used.add('vo2'); used.add('hrv'); used.add('rhr'); used.add('volume'); // tiles do Início (MetricTile)
    for (const id of used) expect(METRIC_IDS, id).toContain(id);
    for (const id of METRIC_IDS) expect(used.has(id), `${id} sem tela`).toBe(true);
  });
});

describe('explicações de primeiro uso', () => {
  it('abre a primeira não vista, na ordem da tela', () => {
    expect(firstUnseen(['vo2', 'hrv', 'rhr'], new Set())).toBe('vo2');
    expect(firstUnseen(['vo2', 'hrv', 'rhr'], new Set(['vo2']))).toBe('hrv');
    expect(firstUnseen(['vo2', 'hrv'], new Set(['vo2', 'hrv']))).toBeNull();
  });
});

describe('primeiro resultado', () => {
  it('com dados mostra recuperação, potencial, carga e próximo passo', () => {
    const asOf = '2026-12-05';
    const ins = firstInsights(analyze(demoDataset(asOf), asOf));
    const keys = ins.map((i) => i.key);
    expect(keys).toContain('fitness');
    expect(keys).toContain('next');
    expect(ins.length).toBeGreaterThanOrEqual(3);
    for (const i of ins) {
      expect(i.value.length).toBeGreaterThan(0);
      expect(METRICS[i.metric]).toBeDefined();
    }
    const fit = ins.find((i) => i.key === 'fitness')!;
    expect(fit.value).toMatch(/^\d+:\d{2}(:\d{2})?$/);
  });

  it('sem dados não inventa resultados: só orienta a importar', () => {
    const ins = firstInsights(analyze(EMPTY, '2026-12-05'));
    expect(ins.map((i) => i.key)).toEqual(['next']);
    expect(ins[0].detail).toMatch(/Importe/);
  });
});
