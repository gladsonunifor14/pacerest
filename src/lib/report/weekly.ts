// Relatório semanal (segunda a domingo) — função pura, usada pela Edge Function weekly-report
// e pelos testes. Reaproveita o mesmo motor de análise do app (src/lib/analytics).
import { analyze } from '../analytics/index.ts';
import { formatDuration, formatPace } from '../analytics/race.ts';
import { SPORTS, sessionLoad, sportCategory, type RpeCalibration, type SportCategory } from '../analytics/sport.ts';
import { addDays, mean, round, toDay } from '../analytics/util.ts';
import type { Dataset } from '../types.ts';

export interface WeeklyReport {
  hasData: boolean;
  subject: string;
  html: string;
  text: string;
}

interface WeekSport { key: SportCategory; label: string; color: string; sessions: number; minutes: number; km: number; load: number }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const nf = (v: number, d = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });
const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, '0')}` : `${Math.round(min)} min`);
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
// cores fixas para e-mail (sem variáveis CSS); mesma paleta do tema claro
const HEX: Record<string, string> = { run: '#e2470f', bike: '#3a49c9', swim: '#00a383', strength: '#b98a00', other: '#63678a' };

function weekStats(ds: Dataset, start: string, end: string, maxHr: number, restHr: number, cal: RpeCalibration | null) {
  const acts = ds.activities.filter((a) => { const d = toDay(a.start_time); return d >= start && d <= end; });
  const sports: WeekSport[] = SPORTS.map((sp) => {
    const xs = acts.filter((a) => sportCategory(a.sport) === sp.key);
    return {
      key: sp.key, label: sp.label, color: HEX[sp.key], sessions: xs.length,
      minutes: xs.reduce((s, a) => s + (a.duration_s ?? 0) / 60, 0),
      km: xs.reduce((s, a) => s + (a.distance_m ?? 0), 0) / 1000,
      load: xs.reduce((s, a) => s + sessionLoad(a, maxHr, restHr, cal), 0),
    };
  }).filter((s) => s.sessions > 0);
  const days = ds.daily.filter((d) => d.day >= start && d.day <= end);
  const avg = (pick: (d: (typeof days)[number]) => number | null) => mean(days.map(pick).filter((x): x is number => x != null));
  return {
    sessions: acts.length,
    minutes: sports.reduce((s, x) => s + x.minutes, 0),
    load: sports.reduce((s, x) => s + x.load, 0),
    sports,
    sleepH: (() => { const v = avg((d) => d.sleep_seconds); return v == null ? null : v / 3600; })(),
    hrv: avg((d) => d.hrv_night_ms),
    rhr: avg((d) => d.resting_hr),
    rpeKnown: acts.filter((a) => a.rpe != null).length,
  };
}

/** Monta o relatório da semana [weekStart, weekStart+6] (segunda a domingo). */
export function buildWeeklyReport(ds: Dataset, opts: { name: string; weekStart: string; appUrl: string }): WeeklyReport {
  const start = opts.weekStart, end = addDays(start, 6);
  const a = analyze(ds, end);
  const w = weekStats(ds, start, end, a.maxHr, a.restHr, a.rpeCal);
  const p = weekStats(ds, addDays(start, -7), addDays(start, -1), a.maxHr, a.restHr, a.rpeCal);
  const first = esc(opts.name.split(' ')[0] || 'atleta');
  const period = `${dm(start)} a ${dm(end)}`;
  const subject = `PaceRest · sua semana de ${period}`;
  if (!w.sessions && w.sleepH == null && w.hrv == null) {
    return { hasData: false, subject, html: '', text: '' };
  }

  const loadDelta = p.load ? Math.round((w.load / p.load - 1) * 100) : null;
  const acwr = a.load.current?.acwr ?? null;
  const risk = a.load.current?.risk ?? 'unknown';
  const riskText = { high: 'subindo muito rápido', caution: 'subindo rápido', optimal: 'estável', low: 'abaixo do habitual', unknown: 'sem histórico suficiente' }[risk];
  const riskColor = { high: '#b7791f', caution: '#b7791f', optimal: '#18864b', low: '#63678a', unknown: '#63678a' }[risk];
  const hrvBase = a.recovery.hrv?.mean ?? null;
  const rhrBase = a.recovery.rhr?.mean ?? null;
  const vo2 = a.vo2.current, vo2d = a.cards.vo2.delta;
  const r10 = a.races.find((r) => r.key === '10k'), rHalf = a.races.find((r) => r.key === 'half');
  const recos = a.recos.filter((r) => r.level !== 'good').slice(0, 3);
  const verdict = a.recovery.verdict;

  // ── texto puro (fallback de e-mail e base do futuro WhatsApp)
  const lines = [
    `Olá, ${opts.name.split(' ')[0] || 'atleta'}! Sua semana no PaceRest (${period}):`,
    `• ${w.sessions} treino(s), ${hm(w.minutes)} · carga ${nf(w.load)} UA${loadDelta != null ? ` (${loadDelta > 0 ? '+' : ''}${loadDelta}% vs semana anterior)` : ''}`,
    ...w.sports.map((s) => `  - ${s.label}: ${s.sessions}× · ${hm(s.minutes)}${s.km >= 0.1 ? ` · ${nf(s.km, 1)} km` : ''}`),
    acwr != null ? `• Relação aguda:crônica ${nf(acwr, 2)} — ${riskText}` : '',
    w.sleepH != null ? `• Sono médio ${nf(w.sleepH, 1)} h` : '',
    w.hrv != null ? `• VFC média ${nf(w.hrv)} ms${hrvBase ? ` (base ${nf(hrvBase)} ms)` : ''}` : '',
    w.rhr != null ? `• FC de repouso ${nf(w.rhr)} bpm${rhrBase ? ` (base ${nf(rhrBase)})` : ''}` : '',
    vo2 != null ? `• VO2máx ${nf(vo2, 1)}${vo2d != null ? ` (${vo2d > 0 ? '+' : ''}${nf(vo2d, 1)} em 30 dias)` : ''}` : '',
    r10?.now ? `• Previsão 10 km ${formatDuration(r10.now)}${rHalf?.now ? ` · meia ${formatDuration(rHalf.now)}` : ''}` : '',
    `Recuperação: ${verdict.title}.`,
    ...(recos.length ? ['Para esta semana:', ...recos.map((r) => `- ${r.title}: ${r.text}`)] : []),
    `Ver tudo: ${opts.appUrl}/inicio`,
  ].filter(Boolean);
  const text = lines.join('\n');

  // ── HTML (tabelas e estilos inline para clientes de e-mail)
  const metric = (label: string, value: string, sub = '') =>
    `<td style="padding:10px 12px;background:#f4f4f9;border-radius:10px" valign="top"><div style="font-size:12px;color:#63678a">${label}</div><div style="font-size:20px;font-weight:800;color:#12142b">${value}</div>${sub ? `<div style="font-size:12px;color:#63678a">${sub}</div>` : ''}</td>`;
  const pct = (v: number, base: number | null, goodUp: boolean) => {
    if (base == null || !base) return '';
    const d = round((v / base - 1) * 100, 0);
    const good = d === 0 ? null : d > 0 === goodUp;
    return `<span style="color:${good == null ? '#63678a' : good ? '#18864b' : '#d1241a'}">${d > 0 ? '+' : ''}${d}% vs base</span>`;
  };
  const maxLoad = Math.max(...w.sports.map((s) => s.load), 1);
  const sportRows = w.sports.map((s) => `
    <tr>
      <td style="padding:6px 0;font-size:14px;color:#12142b;white-space:nowrap"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${s.color};margin-right:6px"></span>${s.label}</td>
      <td style="padding:6px 8px;font-size:13px;color:#484c6e;white-space:nowrap">${s.sessions}× · ${hm(s.minutes)}${s.km >= 0.1 ? ` · ${nf(s.km, 1)} km` : ''}</td>
      <td style="padding:6px 0;width:40%"><div style="height:8px;border-radius:4px;background:${s.color};width:${Math.max(4, Math.round((s.load / maxLoad) * 100))}%"></div></td>
    </tr>`).join('');
  const recoHtml = recos.map((r) => `<li style="margin:0 0 8px"><strong style="color:#12142b">${esc(r.title)}</strong><br><span style="color:#484c6e">${esc(r.text)}</span></li>`).join('');

  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4f4f9;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#12142b">
<div style="display:none;max-height:0;overflow:hidden">${w.sessions} treinos · carga ${nf(w.load)} UA · ${esc(verdict.title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;padding:24px">
  <tr><td>
    <div style="font-size:20px;font-weight:800">Pace<span style="color:#c93c08">Rest</span></div>
    <h1 style="font-size:24px;line-height:1.2;margin:14px 0 4px">Sua semana, ${first}</h1>
    <div style="font-size:14px;color:#63678a">${period} · segunda a domingo</div>
  </td></tr>
  <tr><td style="padding-top:18px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="6"><tr>
      ${metric('Treinos', String(w.sessions), hm(w.minutes))}
      ${metric('Carga', `${nf(w.load)} UA`, loadDelta != null ? `${loadDelta > 0 ? '+' : ''}${loadDelta}% vs semana anterior` : '')}
      ${metric('Aguda:crônica', acwr != null ? nf(acwr, 2) : '—', `<span style="color:${riskColor}">${riskText}</span>`)}
    </tr></table>
  </td></tr>
  ${w.sports.length ? `<tr><td style="padding-top:14px"><h2 style="font-size:16px;margin:0 0 6px">Por esporte</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${sportRows}</table>
    <div style="font-size:12px;color:#63678a;margin-top:4px">Carga = esforço percebido (RPE) × minutos. RPE informado em ${w.rpeKnown} de ${w.sessions} treinos; os demais foram estimados pela FC.</div></td></tr>` : ''}
  <tr><td style="padding-top:16px"><h2 style="font-size:16px;margin:0 0 6px">Recuperação</h2>
    <div style="font-size:14px;color:${verdict.level === 'good' ? '#18864b' : verdict.level === 'bad' ? '#d1241a' : verdict.level === 'caution' ? '#b7791f' : '#63678a'};font-weight:700;margin-bottom:8px">${esc(verdict.title)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="6"><tr>
      ${metric('Sono médio', w.sleepH != null ? `${nf(w.sleepH, 1)} h` : '—', w.sleepH != null && w.sleepH < 7 ? '<span style="color:#b7791f">abaixo de 7 h</span>' : '')}
      ${metric('VFC noturna', w.hrv != null ? `${nf(w.hrv)} ms` : '—', w.hrv != null ? pct(w.hrv, hrvBase, true) : '')}
      ${metric('FC repouso', w.rhr != null ? `${nf(w.rhr)} bpm` : '—', w.rhr != null ? pct(w.rhr, rhrBase, false) : '')}
    </tr></table>
  </td></tr>
  ${vo2 != null ? `<tr><td style="padding-top:16px"><h2 style="font-size:16px;margin:0 0 6px">Condicionamento</h2>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="6"><tr>
      ${metric('VO2máx', nf(vo2, 1), vo2d != null ? `${vo2d > 0 ? '+' : ''}${nf(vo2d, 1)} em 30 dias` : '')}
      ${r10?.now ? metric('10 km', formatDuration(r10.now), `${formatPace(r10.now / 10)} /km`) : ''}
      ${rHalf?.now ? metric('Meia', formatDuration(rHalf.now), `${formatPace(rHalf.now / 21.0975)} /km`) : ''}
    </tr></table></td></tr>` : ''}
  ${recos.length ? `<tr><td style="padding-top:16px"><h2 style="font-size:16px;margin:0 0 8px">Para esta semana</h2><ul style="padding-left:18px;margin:0;font-size:14px;line-height:1.45">${recoHtml}</ul></td></tr>` : ''}
  <tr><td style="padding-top:18px" align="left">
    <a href="${esc(opts.appUrl)}/inicio" style="display:inline-block;background:#c93c08;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px">Abrir o PaceRest</a>
  </td></tr>
  <tr><td style="padding-top:20px;font-size:12px;color:#63678a;line-height:1.5">
    Recomendações educativas; não substituem orientação médica ou de treinador.<br>
    Você recebe este resumo porque ativou o relatório semanal. Para parar, desative em <a href="${esc(opts.appUrl)}/perfil" style="color:#2f3aa8">Perfil → Relatório semanal</a>.
  </td></tr>
</table></td></tr></table></body></html>`;
  return { hasData: true, subject, html, text };
}

/** Segunda-feira da semana anterior (semana completa), dado "hoje" no fuso do usuário. */
export function lastCompleteWeekStart(today: string): string {
  const d = new Date(today + 'T12:00:00Z');
  const dow = (d.getUTCDay() + 6) % 7; // 0 = segunda
  return addDays(addDays(today, -dow), -7);
}
