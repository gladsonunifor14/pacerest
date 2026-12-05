// Cards da tela Início, previsões de prova com evolução e recomendações.
import type { Activity, DailyMetric } from '../types.ts';
import type { LoadAnalysis } from './load.ts';
import type { RecoveryAnalysis } from './recovery.ts';
import type { ZoneAnalysis } from './training.ts';
import { RACES, predictRaceSeconds, vdotFromPerformance, volumeAdjustment, type RaceKey } from './race.ts';
import { vo2At, vo2Observations, type Vo2Forecast } from './vo2.ts';
import { addDays, clamp, daysBetween, isRun, mean, round, toDay } from './util.ts';
import type { SportSummary } from './sport.ts';

export interface MetricCardData {
  value: number | null;
  previous: number | null; // valor 30 dias antes / período anterior
  delta: number | null;
  spark: { day: string; v: number | null }[];
}

export interface HomeCards { vo2: MetricCardData; hrv: MetricCardData; rhr: MetricCardData; volume: MetricCardData & { runs: number } }

function seriesLast(daily: DailyMetric[], pick: (d: DailyMetric) => number | null, asOf: string, n = 30) {
  return daily.filter((d) => d.day > addDays(asOf, -n) && d.day <= asOf).sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({ day: d.day, v: pick(d) }));
}

function avgWindow(daily: DailyMetric[], pick: (d: DailyMetric) => number | null, from: string, to: string) {
  return mean(daily.filter((d) => d.day > from && d.day <= to).map(pick).filter((x): x is number => x != null));
}

export function homeCards(activities: Activity[], daily: DailyMetric[], asOf: string): HomeCards {
  const obs = vo2Observations(activities, daily);
  const vo2Now = vo2At(obs, asOf);
  const vo2Prev = vo2At(obs, addDays(asOf, -30));
  const vo2Spark = Array.from({ length: 30 }, (_, i) => { const d = addDays(asOf, i - 29); return { day: d, v: vo2At(obs, d) }; });

  const hrvNow = avgWindow(daily, (d) => d.hrv_night_ms, addDays(asOf, -7), asOf);
  const hrvPrev = avgWindow(daily, (d) => d.hrv_night_ms, addDays(asOf, -37), addDays(asOf, -30));
  const rhrNow = avgWindow(daily, (d) => d.resting_hr, addDays(asOf, -7), asOf);
  const rhrPrev = avgWindow(daily, (d) => d.resting_hr, addDays(asOf, -37), addDays(asOf, -30));

  const runs = activities.filter((a) => isRun(a.sport));
  const km = (from: string, to: string) => runs.filter((a) => { const d = toDay(a.start_time); return d > from && d <= to; }).reduce((s, a) => s + (a.distance_m ?? 0), 0) / 1000;
  const volNow = km(addDays(asOf, -30), asOf);
  const volPrev = km(addDays(asOf, -60), addDays(asOf, -30));
  const weekly = Array.from({ length: 30 }, (_, i) => { const d = addDays(asOf, i - 29); return { day: d, v: round(km(addDays(d, -1), d), 1) }; });

  const r = (x: number | null, d = 1) => (x == null ? null : round(x, d));
  const delta = (a: number | null, b: number | null, d = 1) => (a == null || b == null ? null : round(a - b, d));
  return {
    vo2: { value: vo2Now, previous: vo2Prev, delta: delta(vo2Now, vo2Prev), spark: vo2Spark },
    hrv: { value: r(hrvNow, 0), previous: r(hrvPrev, 0), delta: delta(hrvNow, hrvPrev, 0), spark: seriesLast(daily, (d) => d.hrv_night_ms, asOf) },
    rhr: { value: r(rhrNow, 0), previous: r(rhrPrev, 0), delta: delta(rhrNow, rhrPrev, 0), spark: seriesLast(daily, (d) => d.resting_hr, asOf) },
    volume: {
      value: round(volNow, 1), previous: round(volPrev, 1), delta: round(volNow - volPrev, 1), spark: weekly,
      runs: runs.filter((a) => toDay(a.start_time) > addDays(asOf, -30)).length,
    },
  };
}

// ─────────────── Provas ───────────────
export interface RacePrediction {
  key: RaceKey;
  label: string;
  meters: number;
  now: number | null; // s
  lo: number | null; // s, faixa provável (mais rápido)
  hi: number | null; // s, faixa provável (mais lento)
  before: number | null; // s, 30 dias atrás
  in30: number | null; // s, pela previsão de VO2
  deltaS: number | null; // now - before (negativo = melhorou)
  deltaPct: number | null;
  volumeAdjPct: number; // correção de volume aplicada (%)
  series: { day: string; t: number | null; f: number | null }[];
}

export interface BestEffort { day: string; km: number; seconds: number; vdot: number }

export interface RaceBasis {
  vo2: number | null; // VO2máx do relógio
  effort: BestEffort | null; // melhor esforço forte dos últimos 90 dias
  vdot: number | null; // VDOT usado (combinação)
  weeklyKm: number | null; // média semanal de corrida (8 semanas)
}

/**
 * Melhor esforço "forte" dos últimos 90 dias (corrida inteira ≥ 3 km), convertido em VDOT.
 * Forte = RPE ≥ 7, FC média ≥ 85% da máxima ou TE aeróbico ≥ 4 — corridas leves subestimariam o VDOT.
 */
export function bestEffortVdot(activities: Activity[], maxHr: number, asOf: string, days = 90): BestEffort | null {
  let best: BestEffort | null = null;
  for (const a of activities) {
    const d = toDay(a.start_time);
    if (!isRun(a.sport) || d <= addDays(asOf, -days) || d > asOf) continue;
    const m = a.distance_m ?? 0, s = a.duration_s ?? 0;
    if (m < 3000 || s <= 0) continue;
    const speed = m / (s / 60); // m/min
    if (speed > 400 || speed < 100) continue; // GPS improvável (< 2:30/km ou > 10:00/km)
    const hard = (a.rpe ?? 0) >= 7 || (a.avg_hr != null && a.avg_hr / maxHr >= 0.85) || (a.aerobic_te ?? 0) >= 4;
    if (!hard) continue;
    const vdot = vdotFromPerformance(m, s);
    if (!best || vdot > best.vdot) best = { day: d, km: round(m / 1000, 1), seconds: Math.round(s), vdot: round(vdot, 1) };
  }
  return best;
}

export function weeklyRunKm(activities: Activity[], asOf: string, weeks = 8): number | null {
  const runs = activities.filter((a) => isRun(a.sport) && toDay(a.start_time) > addDays(asOf, -7 * weeks) && toDay(a.start_time) <= asOf);
  if (!runs.length) return null;
  return round(runs.reduce((s, a) => s + (a.distance_m ?? 0), 0) / 1000 / weeks, 1);
}

/**
 * VDOT combinado: média entre o VO2máx do relógio e o VDOT do melhor esforço forte recente
 * (limitado a ±6 do relógio, para conter erros de GPS/percurso). Sem esforço forte, usa só o relógio.
 */
export function raceBasis(activities: Activity[], daily: DailyMetric[], maxHr: number, asOf: string): RaceBasis {
  const vo2 = vo2At(vo2Observations(activities, daily), asOf);
  const effort = bestEffortVdot(activities, maxHr, asOf);
  const weeklyKm = weeklyRunKm(activities, asOf);
  let vdot: number | null = vo2;
  if (vo2 != null && effort) vdot = (vo2 + clamp(effort.vdot, vo2 - 6, vo2 + 6)) / 2;
  else if (vo2 == null && effort) vdot = effort.vdot;
  return { vo2, effort, vdot: vdot == null ? null : round(vdot, 1), weeklyKm };
}

/** Faixa provável: ±2 VDOT (≈ ±4% no tempo, ordem do erro individual do VO2máx de relógio). */
const BAND_VDOT = 2;

export function racePredictions(activities: Activity[], daily: DailyMetric[], forecast: Vo2Forecast, asOf: string, maxHr = 190): RacePrediction[] {
  const obs = vo2Observations(activities, daily);
  const basis = raceBasis(activities, daily, maxHr, asOf);
  // desloca toda a série pelo mesmo ajuste do esforço real, para a evolução continuar comparável
  const offset = basis.vdot != null && basis.vo2 != null ? basis.vdot - basis.vo2 : 0;
  return RACES.map((r) => {
    const adj = volumeAdjustment(r.meters, basis.weeklyKm);
    const time = (vdot: number | null) => (vdot ? Math.round(predictRaceSeconds(vdot, r.meters) * (1 + adj)) : null);
    const series: RacePrediction['series'] = [];
    for (let i = -30; i <= 0; i++) {
      const d = addDays(asOf, i);
      const v = vo2At(obs, d);
      series.push({ day: d, t: time(v ? v + offset : null), f: null });
    }
    for (const p of forecast.points) {
      if (p.day >= asOf && p.forecast != null) {
        const ex = series.find((s) => s.day === p.day);
        const t = time(p.forecast + offset);
        if (ex) ex.f = t; else series.push({ day: p.day, t: null, f: t });
      }
    }
    const beforeV = vo2At(obs, addDays(asOf, -30));
    const now = basis.vdot != null ? time(basis.vdot) : null;
    const before = time(beforeV ? beforeV + offset : null);
    const in30 = time(forecast.in30 ? forecast.in30 + offset : null);
    const lo = basis.vdot != null ? Math.round(predictRaceSeconds(basis.vdot + BAND_VDOT, r.meters) * (1 + adj / 2)) : null;
    const hi = basis.vdot != null ? Math.round(predictRaceSeconds(basis.vdot - BAND_VDOT, r.meters) * (1 + adj * 1.5)) : null;
    return {
      key: r.key, label: r.label, meters: r.meters, now, lo, hi, before, in30,
      deltaS: now != null && before != null ? now - before : null,
      deltaPct: now != null && before ? round(((now - before) / before) * 100, 1) : null,
      volumeAdjPct: round(adj * 100, 1),
      series,
    };
  });
}

// ─────────────── Recomendações ───────────────
export type RecoKind = 'treino' | 'pausa' | 'descanso' | 'sono';
export interface Recommendation { kind: RecoKind; level: 'info' | 'warn' | 'alert' | 'good'; title: string; text: string }

export interface TrainingGap { start: string; end: string; days: number }

export function trainingGaps(activities: Activity[], asOf: string, minDays = 5, lookback = 120): TrainingGap[] {
  const days = [...new Set(activities.filter((a) => isRun(a.sport)).map((a) => toDay(a.start_time)))].filter((d) => d > addDays(asOf, -lookback)).sort();
  const gaps: TrainingGap[] = [];
  for (let i = 1; i < days.length; i++) {
    const g = daysBetween(days[i - 1], days[i]) - 1;
    if (g >= minDays) gaps.push({ start: addDays(days[i - 1], 1), end: addDays(days[i], -1), days: g });
  }
  const last = days.at(-1);
  if (last) {
    const g = daysBetween(last, asOf);
    if (g >= minDays) gaps.push({ start: addDays(last, 1), end: asOf, days: g });
  }
  return gaps;
}

export function recommendations(
  activities: Activity[],
  asOf: string,
  load: LoadAnalysis,
  recovery: RecoveryAnalysis,
  zones: ZoneAnalysis,
  forecast: Vo2Forecast,
  sports: SportSummary[] = [],
): Recommendation[] {
  const out: Recommendation[] = [];
  const runs = activities.filter((a) => isRun(a.sport));
  const lastRun = runs.map((a) => toDay(a.start_time)).sort().at(-1);
  const since = lastRun ? daysBetween(lastRun, asOf) : null;

  // ── Pausas
  const gaps = trainingGaps(activities, asOf);
  if (since != null && since >= 7) {
    out.push({ kind: 'pausa', level: since >= 14 ? 'alert' : 'warn', title: `${since} dias sem correr`, text: since >= 14
      ? 'Após 2+ semanas parado o VO2máx começa a cair (~4–7%). Retome com 60–70% do volume anterior, só em Z1–Z2, por 1–2 semanas, antes de voltar aos intervalados.'
      : 'Retome com corridas leves e curtas (30–40 min em Z2) e aumente aos poucos: nenhuma corrida mais de 10% maior que a mais longa dos 30 dias anteriores.' });
  }
  const pastGaps = gaps.filter((g) => g.end !== asOf);
  if (pastGaps.length) {
    const longest = pastGaps.reduce((a, b) => (b.days > a.days ? b : a));
    out.push({ kind: 'pausa', level: pastGaps.length >= 3 ? 'warn' : 'info',
      title: `${pastGaps.length} pausa(s) de 5+ dias nos últimos 4 meses`,
      text: `A maior foi de ${longest.days} dias (${longest.start.slice(8)}/${longest.start.slice(5, 7)}–${longest.end.slice(8)}/${longest.end.slice(5, 7)}). Consistência gera mais adaptação que treinos isolados fortes: prefira 3–4 corridas curtas por semana a semanas paradas.` });
  }

  // ── Treino
  const acwr = load.current?.acwr;
  // Pico em uma corrida isolada (Frandsen et al., BJSM 2025): o sinal de lesão mais consistente em corredores
  const spike = load.spikes.filter((x) => x.day > addDays(asOf, -14)).at(-1);
  if (spike) out.push({ kind: 'treino', level: spike.band === '10-30' ? 'warn' : 'alert', title: `Corrida ${spike.pct.toLocaleString('pt-BR')}% acima da mais longa do mês`, text: `Em ${spike.day.slice(8)}/${spike.day.slice(5, 7)} você correu ${spike.km} km; a maior dos 30 dias anteriores era ${spike.longestKm} km. Corridas mais de 10% maiores que a mais longa do mês foram ligadas a mais lesões por sobrecarga (+64% a +128%). Aumente o longão aos poucos.` });
  if (load.longRun) out.push({ kind: 'treino', level: 'info', title: `Próximo longão: até ${load.longRun.capKm.toLocaleString('pt-BR')} km`, text: `Sua corrida mais longa dos últimos 30 dias foi de ${load.longRun.longestKm.toLocaleString('pt-BR')} km. Manter cada corrida até 10% acima dela reduz o risco de lesão mais do que limitar o volume semanal.` });
  // Relação aguda:crônica: contexto de progressão, não preditor de lesão
  if (acwr != null && acwr > 1.5) out.push({ kind: 'treino', level: 'warn', title: `Carga subindo muito rápido (aguda:crônica ${acwr})`, text: 'A carga desta semana está bem acima do seu habitual. Segure o volume, mantenha só um treino de qualidade e observe sono, VFC e dores.' });
  else if (acwr != null && acwr > 1.3) out.push({ kind: 'treino', level: 'info', title: `Carga subindo rápido (aguda:crônica ${acwr})`, text: 'Evite somar novos aumentos nos próximos dias, principalmente no longão.' });
  else if (acwr != null && acwr < 0.8 && (since ?? 99) < 7) out.push({ kind: 'treino', level: 'info', title: 'Carga abaixo do habitual', text: 'Bom momento para aumentar gradualmente ou incluir um treino de qualidade.' });
  if (zones.last30.minutes && zones.lowPct30 < 70) out.push({ kind: 'treino', level: 'warn', title: 'Treinos leves rápidos demais', text: `Só ${zones.lowPct30}% do tempo abaixo de ~80% da FCmáx. Corra os dias fáceis em ritmo de conversa para ganhar base aeróbia.` });
  if (zones.last30.minutes && zones.modPct30 + zones.highPct30 < 8) out.push({ kind: 'treino', level: 'info', title: 'Inclua um treino de qualidade', text: '1 sessão/semana: 4×4 min forte (90–95% FCmáx, 3 min de trote) ou 20–30 min no limiar.' });
  if (forecast.delta30 != null && forecast.delta30 > 0.3) out.push({ kind: 'treino', level: 'good', title: `VO2máx em alta (+${forecast.delta30} previsto em 30 dias)`, text: 'Mantenha a consistência e a distribuição atual de intensidade.' });

  // ── Multiesporte
  const by = (k: string) => sports.find((x) => x.key === k);
  const strength = by('strength'), run = by('run');
  const totalSessions = sports.reduce((n, x) => n + x.sessions, 0);
  if (run && run.sessions >= 4 && (!strength || strength.sessions < 4)) {
    out.push({ kind: 'treino', level: 'info', title: 'Pouca musculação para quem corre', text: `${strength?.sessions ?? 0} sessão(ões) de força em 30 dias. Duas por semana (agachamento, levantamento terra, panturrilha, core) reduzem o risco de lesão e melhoram a economia de corrida.` });
  }
  const cross = sports.filter((x) => x.key === 'bike' || x.key === 'swim').reduce((n, x) => n + x.loadShare, 0);
  if (run && cross >= 15 && (load.current?.acwr ?? 0) > 1.3) {
    out.push({ kind: 'treino', level: 'info', title: 'Cross-training também conta na carga', text: `Ciclismo e natação somam ${cross}% da sua carga do mês. Eles poupam o impacto, mas cansam o sistema cardiovascular: considere-os ao planejar os treinos fortes de corrida.` });
  }
  const known = sports.reduce((n, x) => n + x.rpeKnown, 0);
  if (totalSessions >= 5 && known / totalSessions < 0.5) {
    out.push({ kind: 'treino', level: 'info', title: 'Registre o esforço percebido (RPE)', text: `Só ${known} de ${totalSessions} treinos do mês têm RPE; nos outros a carga é estimada pela FC. Avalie o esforço de 1 a 10 no relógio ao salvar a atividade, ou no PaceRest em Treino → Esforço percebido.` });
  }

  // ── Descanso
  if (recovery.verdict.level === 'bad' || recovery.verdict.level === 'caution') {
    out.push({ kind: 'descanso', level: recovery.verdict.level === 'bad' ? 'alert' : 'warn', title: recovery.verdict.title, text: recovery.verdict.reasons.slice(0, 2).join(' ') + ' ' + (recovery.actions[0] ?? '') });
  }
  const restDays7 = 7 - new Set(activities.filter((a) => toDay(a.start_time) > addDays(asOf, -7)).map((a) => toDay(a.start_time))).size;
  if (restDays7 === 0) out.push({ kind: 'descanso', level: 'warn', title: 'Nenhum dia de descanso na semana', text: 'Programe ao menos 1 dia de descanso total ou mobilidade por semana — é no descanso que a adaptação acontece.' });
  if (load.monotony != null && load.monotony > 2) out.push({ kind: 'descanso', level: 'warn', title: 'Treinos muito monótonos', text: `Monotonia de ${load.monotony} (>2): alterne dias fortes e leves para reduzir o risco de overtraining.` });

  // ── Sono
  const s = recovery.sleep;
  if (s.avgH != null) {
    if (s.avgH < 7) out.push({ kind: 'sono', level: s.avgH < 6.5 ? 'alert' : 'warn', title: `Sono médio de ${s.avgH} h`, text: `${s.nightsUnder7} noite(s) abaixo de 7 h na semana. Atletas recuperam melhor com 7–9 h: fixe horário de dormir e evite telas 1 h antes.` });
    else out.push({ kind: 'sono', level: 'good', title: `Sono em dia (${s.avgH} h)`, text: 'Continue priorizando regularidade de horário.' });
    if (s.score != null && s.score < 70) out.push({ kind: 'sono', level: 'warn', title: `Qualidade do sono ${s.score}/100`, text: 'Quarto escuro, silencioso e fresco (18–20 °C) e rotina de desaceleração antes de deitar.' });
  }
  if (!out.length) out.push({ kind: 'treino', level: 'info', title: 'Importe seus dados', text: 'Importe atividades e métricas diárias do Garmin para receber recomendações.' });

  const order = { alert: 0, warn: 1, info: 2, good: 3 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
