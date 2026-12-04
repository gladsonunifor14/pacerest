// Recuperação: sono, VFC, FC de repouso, SpO2, respiração, estresse e Body Battery versus carga.
import type { DailyMetric } from '../types.ts';
import type { LoadAnalysis } from './load.ts';
import { addDays, mean, round, sd } from './util.ts';

export interface Baseline { mean: number; sd: number; recent: number; z: number; deltaPct: number }

export interface RecoveryDay {
  day: string;
  sleepH: number | null;
  deepH: number | null;
  remH: number | null;
  lightH: number | null;
  sleepScore: number | null;
  hrv: number | null;
  hrvLo: number | null;
  hrvHi: number | null;
  rhr: number | null;
  spo2: number | null;
  resp: number | null;
  stress: number | null;
  bbHigh: number | null;
  bbLow: number | null;
  acute: number | null;
  recoveryIndex: number | null;
}

export interface RecoveryAnalysis {
  days: RecoveryDay[];
  hrv: Baseline | null;
  rhr: Baseline | null;
  sleep: { avgH: number | null; deepPct: number | null; remPct: number | null; score: number | null; nightsUnder7: number };
  spo2: Baseline | null;
  resp: Baseline | null;
  stress: Baseline | null;
  bbHigh: Baseline | null;
  verdict: { level: 'good' | 'caution' | 'bad' | 'unknown'; title: string; reasons: string[] };
  actions: string[];
}

function baseline(daily: DailyMetric[], pick: (d: DailyMetric) => number | null, asOf: string, recentDays = 7, baseDays = 60): Baseline | null {
  const base = daily.filter((d) => d.day > addDays(asOf, -baseDays) && d.day <= addDays(asOf, -recentDays)).map(pick).filter((x): x is number => x != null);
  const recent = daily.filter((d) => d.day > addDays(asOf, -recentDays) && d.day <= asOf).map(pick).filter((x): x is number => x != null);
  if (base.length < 7 || recent.length < 2) return null;
  const m = mean(base)!;
  const s = Math.max(sd(base) ?? 0, m * 0.02);
  const r = mean(recent)!;
  return { mean: round(m, 1), sd: round(s, 1), recent: round(r, 1), z: round((r - m) / s, 2), deltaPct: round((r / m - 1) * 100, 1) };
}

const h = (s: number | null) => (s == null ? null : round(s / 3600, 1));

export function analyzeRecovery(daily: DailyMetric[], load: LoadAnalysis, asOf: string): RecoveryAnalysis {
  const sorted = [...daily].sort((a, b) => a.day.localeCompare(b.day));
  const loadBy = new Map(load.series.map((p) => [p.day, p]));

  // estatísticas de 60d para índice diário (z-scores)
  const win = sorted.filter((d) => d.day > addDays(asOf, -60));
  const stat = (pick: (d: DailyMetric) => number | null) => {
    const xs = win.map(pick).filter((x): x is number => x != null);
    return { m: mean(xs), s: sd(xs) };
  };
  const sHrv = stat((d) => d.hrv_night_ms);
  const sRhr = stat((d) => d.resting_hr);
  const sSleep = stat((d) => d.sleep_seconds);
  const sStress = stat((d) => d.stress_avg);
  const z = (v: number | null, st: { m: number | null; s: number | null }) => (v == null || st.m == null || !st.s ? null : (v - st.m) / st.s);

  const hrvBand = (day: string) => {
    const xs = sorted.filter((d) => d.day > addDays(day, -21) && d.day <= day).map((d) => d.hrv_night_ms).filter((x): x is number => x != null);
    if (xs.length < 7) return [null, null] as const;
    const m = mean(xs)!, s = sd(xs)!;
    return [round(m - s, 0), round(m + s, 0)] as const;
  };

  const days: RecoveryDay[] = sorted.filter((d) => d.day > addDays(asOf, -30) && d.day <= asOf).map((d) => {
    const parts = [z(d.hrv_night_ms, sHrv), (() => { const v = z(d.resting_hr, sRhr); return v == null ? null : -v; })(), z(d.sleep_seconds, sSleep), (() => { const v = z(d.stress_avg, sStress); return v == null ? null : -v; })()].filter((x): x is number => x != null);
    const avgZ = mean(parts);
    const [lo, hi] = hrvBand(d.day);
    return {
      day: d.day,
      sleepH: h(d.sleep_seconds), deepH: h(d.deep_sleep_seconds), remH: h(d.rem_sleep_seconds), lightH: h(d.light_sleep_seconds),
      sleepScore: d.sleep_score, hrv: d.hrv_night_ms, hrvLo: lo, hrvHi: hi, rhr: d.resting_hr, spo2: d.spo2_avg, resp: d.respiration_avg,
      stress: d.stress_avg, bbHigh: d.body_battery_high, bbLow: d.body_battery_low,
      acute: loadBy.get(d.day)?.acute ?? null,
      recoveryIndex: avgZ == null ? null : Math.round(Math.max(0, Math.min(100, 50 + avgZ * 20))),
    };
  });

  const last7 = sorted.filter((d) => d.day > addDays(asOf, -7) && d.day <= asOf);
  const sleepSecs = last7.map((d) => d.sleep_seconds).filter((x): x is number => x != null);
  const deep = last7.map((d) => d.deep_sleep_seconds).filter((x): x is number => x != null);
  const rem = last7.map((d) => d.rem_sleep_seconds).filter((x): x is number => x != null);
  const totSleep = sleepSecs.reduce((a, b) => a + b, 0);
  const sleep = {
    avgH: sleepSecs.length ? round(mean(sleepSecs)! / 3600, 1) : null,
    deepPct: deep.length && totSleep ? round((deep.reduce((a, b) => a + b, 0) / totSleep) * 100, 0) : null,
    remPct: rem.length && totSleep ? round((rem.reduce((a, b) => a + b, 0) / totSleep) * 100, 0) : null,
    score: mean(last7.map((d) => d.sleep_score).filter((x): x is number => x != null)),
    nightsUnder7: sleepSecs.filter((s) => s < 7 * 3600).length,
  };
  if (sleep.score != null) sleep.score = Math.round(sleep.score);

  const hrv = baseline(sorted, (d) => d.hrv_night_ms, asOf);
  const rhr = baseline(sorted, (d) => d.resting_hr, asOf);
  const spo2 = baseline(sorted, (d) => d.spo2_avg, asOf);
  const resp = baseline(sorted, (d) => d.respiration_avg, asOf);
  const stress = baseline(sorted, (d) => d.stress_avg, asOf);
  const bbHigh = baseline(sorted, (d) => d.body_battery_high, asOf);

  // Pontuação de alerta: sinais de recuperação insuficiente frente à carga
  const reasons: string[] = [];
  let score = 0;
  const acwr = load.current?.acwr ?? null;
  if (hrv && hrv.z < -1) { score += 2; reasons.push(`VFC noturna ${Math.abs(hrv.deltaPct)}% abaixo da sua linha de base (${hrv.recent} vs ${hrv.mean} ms).`); }
  else if (hrv && hrv.z < -0.5) { score += 1; reasons.push(`VFC levemente abaixo da linha de base (${hrv.deltaPct}%).`); }
  if (rhr && rhr.recent - rhr.mean >= 3) { score += 2; reasons.push(`FC de repouso ${round(rhr.recent - rhr.mean, 0)} bpm acima do normal.`); }
  if (sleep.avgH != null && sleep.avgH < 7) { score += sleep.avgH < 6.5 ? 2 : 1; reasons.push(`Média de sono de ${sleep.avgH} h nos últimos 7 dias (ideal ≥ 7–9 h para quem treina).`); }
  if (stress && stress.recent > 40) { score += 1; reasons.push(`Estresse médio elevado (${stress.recent}).`); }
  if (bbHigh && bbHigh.recent < 60) { score += 1; reasons.push(`Body Battery não recarrega bem (pico médio ${bbHigh.recent}).`); }
  if (resp && resp.recent - resp.mean > 1.5) { score += 1; reasons.push(`Respiração noturna acima do normal (+${round(resp.recent - resp.mean, 1)} rpm) — possível sinal de doença ou fadiga.`); }
  if (spo2 && spo2.recent < 94) { score += 1; reasons.push(`SpO2 médio de ${spo2.recent}% (abaixo de 95%).`); }
  if (acwr != null && acwr > 1.3) { score += acwr > 1.5 ? 2 : 1; reasons.push(`Carga aguda alta em relação à crônica (ACWR ${acwr}).`); }

  const hasData = hrv || rhr || sleep.avgH != null;
  let verdict: RecoveryAnalysis['verdict'];
  if (!hasData) verdict = { level: 'unknown', title: 'Dados de recuperação insuficientes', reasons: ['Importe sono, VFC e FC de repouso para esta análise.'] };
  else if (score >= 4) verdict = { level: 'bad', title: 'Recuperação insuficiente para a carga atual', reasons };
  else if (score >= 2) verdict = { level: 'caution', title: 'Recuperação no limite — monitore', reasons };
  else verdict = { level: 'good', title: 'Descanso suficiente para a carga acumulada', reasons: reasons.length ? reasons : ['VFC, FC de repouso e sono estão dentro da sua linha de base.'] };

  const actions: string[] = [];
  if (verdict.level === 'bad') actions.push('Faça 2–3 dias apenas leves (Z1–Z2) ou descanso total antes do próximo treino de qualidade.');
  if (verdict.level === 'caution') actions.push('Troque o próximo treino intenso por um regenerativo de 30–40 min em Z1–Z2.');
  if (sleep.avgH != null && sleep.avgH < 7.5) actions.push('Antecipe o horário de dormir em 30 min e mantenha horário fixo para acordar.');
  if (sleep.deepPct != null && sleep.deepPct < 13) actions.push(`Sono profundo em ${sleep.deepPct}% (ref. 13–23%): evite treinos intensos e álcool à noite; quarto escuro e fresco (18–20 °C).`);
  if (stress && stress.recent > 35) actions.push('Inclua 5–10 min de respiração lenta (6 rpm) após os treinos e antes de dormir.');
  if (verdict.level === 'good' && (acwr == null || acwr < 1.2)) actions.push('Você está bem recuperado: é uma boa janela para um treino de qualidade.');
  return { days, hrv, rhr, sleep, spo2, resp, stress, bbHigh, verdict, actions };
}
