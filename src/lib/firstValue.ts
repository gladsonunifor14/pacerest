import type { Analysis } from './analytics';
import { formatDuration, formatPace } from './analytics/race';
import type { MetricId } from './metrics-info';

/** Destaques do "primeiro resultado" do onboarding: o que os dados já dizem, em linguagem direta. */
export interface Insight {
  key: 'recovery' | 'fitness' | 'load' | 'next';
  metric: MetricId;
  title: string;
  value: string;
  detail: string;
  level: 'good' | 'warn' | 'alert' | 'info';
}

const nf = (v: number, d = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: 0 });

const LOAD_TEXT = {
  high: { value: 'Subindo muito rápido', level: 'alert' },
  caution: { value: 'Subindo rápido', level: 'warn' },
  optimal: { value: 'Estável', level: 'good' },
  low: { value: 'Abaixo do habitual', level: 'info' },
} as const;

export function firstInsights(a: Analysis): Insight[] {
  const out: Insight[] = [];

  const v = a.recovery.verdict;
  if (v.level !== 'unknown') {
    out.push({
      key: 'recovery',
      metric: 'recovery',
      title: 'Como você está hoje',
      value: v.level === 'good' ? 'Bem recuperado' : v.level === 'caution' ? 'Recuperação no limite' : 'Precisa de descanso',
      detail: v.reasons[0] ?? v.title,
      level: v.level === 'good' ? 'good' : v.level === 'caution' ? 'warn' : 'alert',
    });
  }

  const tenK = a.races.find((r) => r.key === '10k');
  const vo2 = a.cards.vo2.value;
  if (tenK?.now != null) {
    const delta = tenK.deltaS != null && Math.abs(tenK.deltaS) >= 1
      ? ` ${tenK.deltaS < 0 ? 'Melhorou' : 'Piorou'} ${formatDuration(Math.abs(tenK.deltaS))} em 30 dias.`
      : '';
    out.push({
      key: 'fitness',
      metric: 'races',
      title: 'Seu potencial nos 10 km',
      value: formatDuration(tenK.now),
      detail: `Ritmo de ${formatPace(tenK.now / 10)}/km${vo2 != null ? `, com VO2máx ${nf(vo2)}` : ''}.${delta}`,
      level: tenK.deltaS != null && tenK.deltaS < 0 ? 'good' : 'info',
    });
  } else if (vo2 != null) {
    out.push({ key: 'fitness', metric: 'vo2', title: 'Seu condicionamento', value: `VO2máx ${nf(vo2)}`, detail: 'Corra com GPS e FC para o app estimar seus tempos de prova.', level: 'info' });
  }

  const cur = a.load.current;
  if (cur && cur.risk !== 'unknown') {
    const t = LOAD_TEXT[cur.risk];
    const ratio = cur.acwr != null ? ` (${nf(cur.acwr, 2)}× o habitual)` : '';
    const lr = a.load.longRun;
    out.push({
      key: 'load',
      metric: 'acwr',
      title: 'Sua carga de treino',
      value: t.value,
      detail: `Última semana em relação ao último mês${ratio}.${lr ? ` Próximo longão: até ${nf(lr.capKm)} km.` : ''}`,
      level: t.level,
    });
  }

  const top = a.recos.find((r) => r.level !== 'good') ?? a.recos[0];
  if (top) out.push({ key: 'next', metric: 'recos', title: 'O que fazer agora', value: top.title, detail: top.text, level: top.level });

  return out;
}
