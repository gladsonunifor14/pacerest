import { describe, expect, it } from 'vitest';
import { buildWeeklyReport, lastCompleteWeekStart } from '../report/weekly';
import { demoDataset } from '../demo';

describe('relatório semanal', () => {
  it('semana completa anterior (segunda a domingo)', () => {
    expect(lastCompleteWeekStart('2026-12-07')).toBe('2026-11-30'); // segunda → semana passada
    expect(lastCompleteWeekStart('2026-12-04')).toBe('2026-11-23'); // sexta
    expect(lastCompleteWeekStart('2026-12-06')).toBe('2026-11-23'); // domingo: semana atual ainda não fechou
  });
  const ds = demoDataset('2026-12-06');
  const r = buildWeeklyReport(ds, { name: 'Ana <b>Lima</b>', weekStart: '2026-11-30', appUrl: 'https://pacerest.netlify.app' });
  it('gera assunto, HTML e texto com os dados da semana', () => {
    expect(r.hasData).toBe(true);
    expect(r.subject).toBe('PaceRest · sua semana de 30/11 a 06/12');
    expect(r.html).toContain('Sua semana, Ana');
    expect(r.html).toContain('Por esporte');
    expect(r.text).toMatch(/treino\(s\)/);
    expect(r.text).toContain('https://pacerest.netlify.app/inicio');
  });
  it('escapa o nome do usuário no HTML', () => {
    const r2 = buildWeeklyReport(ds, { name: '<script>x</script>', weekStart: '2026-11-30', appUrl: 'https://x' });
    expect(r2.html).not.toContain('<script>');
  });
  it('sem dados na semana não envia', () => {
    expect(buildWeeklyReport({ activities: [], daily: [], maxHr: null }, { name: 'A', weekStart: '2026-11-30', appUrl: 'x' }).hasData).toBe(false);
  });
});
