// Previsão de provas pelo modelo VDOT de Jack Daniels (VO2máx -> tempo de prova).
// VO2 demandado: -4.60 + 0.182258 v + 0.000104 v²  (v em m/min)
// %VO2máx sustentável: 0.8 + 0.1894393 e^(-0.012778 t) + 0.2989558 e^(-0.1932605 t)  (t em min)

export const RACES = [
  { key: '5k', label: '5 km', meters: 5000 },
  { key: '10k', label: '10 km', meters: 10000 },
  { key: '15k', label: '15 km', meters: 15000 },
  { key: 'half', label: 'Meia maratona', meters: 21097.5 },
  { key: 'full', label: 'Maratona', meters: 42195 },
] as const;

export type RaceKey = (typeof RACES)[number]['key'];

const vo2Demand = (v: number) => -4.6 + 0.182258 * v + 0.000104 * v * v;
const pctMax = (t: number) => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);

/** VDOT efetivo para correr `meters` em `seconds`. */
export function vdotFromPerformance(meters: number, seconds: number): number {
  const t = seconds / 60;
  return vo2Demand(meters / t) / pctMax(t);
}

/** Tempo previsto (segundos) para a distância dado um VDOT, por bissecção. */
export function predictRaceSeconds(vdot: number, meters: number): number {
  let lo = 1; // minutos
  let hi = 60 * 12;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    // VDOT necessário cai conforme o tempo aumenta
    if (vdotFromPerformance(meters, mid * 60) > vdot) lo = mid;
    else hi = mid;
  }
  return ((lo + hi) / 2) * 60;
}

/**
 * Correção de volume para meia e maratona. VDOT/Riegel tendem a ser otimistas em amadores com pouco
 * volume (Vickers & Vertosick, 2016: metade recebeu previsão de maratona ≥ 10 min rápida demais).
 * Heurística: até +8% na maratona (≤ 16 km/semana) caindo a 0% com ≥ 64 km/semana; metade disso na meia.
 */
export function volumeAdjustment(meters: number, weeklyKm: number | null): number {
  if (weeklyKm == null || meters < 20000) return 0;
  const f = Math.min(1, Math.max(0, (64 - weeklyKm) / 48));
  return round4(f * (meters >= 40000 ? 0.08 : 0.04));
}
const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

export function formatDuration(seconds: number): string {
  const s = Math.round(Math.abs(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

export function formatPace(secPerKm: number): string {
  if (!isFinite(secPerKm) || secPerKm <= 0) return '—';
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`;
}
