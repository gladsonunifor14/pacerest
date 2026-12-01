// Importação de CSV: "Atividades" exportado do Garmin Connect (PT/EN) e métricas diárias
// (modelo PaceRest ou relatórios do Garmin Connect com colunas de data + métricas).
import Papa from 'papaparse';
import type { MappedActivity, MappedDaily } from '../../../supabase/functions/_shared/garmin-map';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const ACT_ALIASES: Record<string, string[]> = {
  type: ['activity type', 'tipo de atividade', 'tipo atividade', 'tipo'],
  date: ['date', 'data', 'start time', 'hora de inicio', 'inicio'],
  title: ['title', 'titulo', 'nome'],
  distance: ['distance', 'distancia', 'distance km', 'distancia km'],
  time: ['time', 'tempo', 'duration', 'duracao', 'moving time', 'tempo em movimento', 'elapsed time', 'tempo decorrido'],
  avgHr: ['avg hr', 'fc media', 'frequencia cardiaca media', 'average heart rate', 'fc med'],
  maxHr: ['max hr', 'fc maxima', 'fc max', 'frequencia cardiaca maxima', 'maximum heart rate'],
  aerTe: ['aerobic te', 'te aerobico', 'efeito de treino aerobico', 'training effect aerobic'],
  anaTe: ['anaerobic te', 'te anaerobico', 'efeito de treino anaerobico'],
  ascent: ['total ascent', 'subida total', 'ganho de elevacao', 'elevation gain'],
  load: ['training load', 'carga de treino', 'training stress score', 'carga'],
  vo2: ['vo2 max', 'vo2max', 'vo2 maximo'],
};

const DAILY_ALIASES: Record<string, string[]> = {
  date: ['date', 'data', 'day', 'dia', 'calendar date'],
  vo2max: ['vo2max', 'vo2 max', 'vo2 maximo'],
  hrv_night_ms: ['hrv ms', 'hrv', 'overnight hrv', 'vfc', 'vfc noturna', 'hrv noturna', 'last night avg', 'media da ultima noite'],
  resting_hr: ['resting hr', 'resting heart rate', 'fc repouso', 'fc de repouso', 'frequencia cardiaca em repouso'],
  sleep_hours: ['sleep hours', 'horas de sono', 'sono h', 'sleep h'],
  sleep_score: ['sleep score', 'pontuacao do sono', 'score do sono', 'qualidade do sono'],
  deep_hours: ['deep sleep hours', 'sono profundo h', 'deep h'],
  rem_hours: ['rem sleep hours', 'sono rem h', 'rem h'],
  spo2_avg: ['spo2', 'spo2 avg', 'oximetria', 'pulse ox', 'media de spo2', 'avg spo2'],
  respiration_avg: ['respiration', 'respiracao', 'avg respiration', 'respiracao media', 'breaths per minute'],
  stress_avg: ['stress', 'estresse', 'avg stress', 'estresse medio', 'stress level'],
  body_battery_high: ['body battery high', 'body battery max', 'body battery maximo', 'bb high'],
  body_battery_low: ['body battery low', 'body battery min', 'body battery minimo', 'bb low'],
};

function headerMap(headers: string[], aliases: Record<string, string[]>) {
  const map: Record<string, string> = {};
  const normed = headers.map((h) => ({ h, n: norm(h) }));
  for (const [key, list] of Object.entries(aliases)) {
    const hit = list.map((a) => normed.find((x) => x.n === a)).find(Boolean) ?? list.map((a) => normed.find((x) => x.n.startsWith(a + ' '))).find(Boolean);
    if (hit) map[key] = hit.h;
  }
  return map;
}

/** Interpreta números em formato PT-BR ou EN ("1.234,5", "1,234.5", "10,5", "--"). */
export function parseNum(raw: unknown, commaDecimal: boolean): number | null {
  if (raw == null) return null;
  let s = String(raw).trim().replace(/\s/g, '');
  if (!s || s === '--' || s === '-') return null;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lc >= 0) s = commaDecimal || !/^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  const n = Number(s.replace(/[^0-9.+-]/g, ''));
  return isFinite(n) ? n : null;
}

/** "1:02:03", "45:12", "45:12.4", "00:45:12" -> segundos */
export function parseDuration(raw: unknown): number | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s || s === '--') return null;
  if (/^\d+([.,]\d+)?$/.test(s)) return Number(s.replace(',', '.')) * 60; // minutos
  const parts = s.split(':').map((p) => Number(p.replace(',', '.')));
  if (parts.some((p) => !isFinite(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

export function parseDate(raw: unknown): Date | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 12), +(m[5] ?? 0), +(m[6] ?? 0));
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 12), +(m[5] ?? 0), +(m[6] ?? 0)); // DD/MM/AAAA
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

const SPORT_PT: [RegExp, string][] = [
  [/esteira|treadmill/i, 'treadmill_running'],
  [/trilha|trail/i, 'trail_running'],
  [/pista|track/i, 'track_running'],
  [/corrida|running|run/i, 'running'],
  [/ciclismo|bike|cycling|pedal/i, 'cycling'],
  [/nata|swim/i, 'swimming'],
  [/caminhada|walk/i, 'walking'],
  [/muscula|strength|forca/i, 'strength_training'],
];
const sportKey = (s: string) => SPORT_PT.find(([re]) => re.test(s))?.[1] ?? (norm(s).replace(/ /g, '_') || 'other');

async function hashId(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface CsvResult {
  kind: 'activities' | 'daily' | 'unknown';
  activities: MappedActivity[];
  daily: MappedDaily[];
  skipped: number;
  columns: string[];
}

export async function parseCsv(text: string): Promise<CsvResult> {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ''), { header: true, skipEmptyLines: true });
  const headers = parsed.meta.fields ?? [];
  const pt = headers.some((h) => /dist[aâ]ncia|tipo de atividade|data|tempo/i.test(h) && !/^date$/i.test(h));
  const act = headerMap(headers, ACT_ALIASES);
  const dm = headerMap(headers, DAILY_ALIASES);
  const rows = parsed.data;

  if (act.type && act.date && (act.distance || act.time)) {
    const out: MappedActivity[] = [];
    let skipped = 0;
    for (const r of rows) {
      const date = parseDate(r[act.date]);
      if (!date) { skipped++; continue; }
      const sport = sportKey(r[act.type] ?? '');
      let dist = parseNum(r[act.distance], pt);
      // Garmin exporta natação em metros e demais esportes em km
      if (dist != null) dist = sport === 'swimming' || dist > 400 ? dist : dist * 1000;
      const dur = parseDuration(r[act.time]);
      const zone = (i: number) => parseDuration(r[headers.find((h) => new RegExp(`(zona|zone) ?${i}`, 'i').test(h)) ?? '']);
      const zones = [1, 2, 3, 4, 5].map(zone);
      const key = `${date.toISOString()}|${sport}|${Math.round(dist ?? 0)}`;
      out.push({
        external_id: `csv-${await hashId(key)}`,
        start_time: date.toISOString(),
        sport,
        distance_m: dist == null ? null : Math.round(dist),
        duration_s: dur == null ? null : Math.round(dur),
        avg_hr: parseNum(r[act.avgHr], pt),
        max_hr: parseNum(r[act.maxHr], pt),
        elevation_gain_m: parseNum(r[act.ascent], pt),
        aerobic_te: parseNum(r[act.aerTe], pt),
        anaerobic_te: parseNum(r[act.anaTe], pt),
        training_load: parseNum(r[act.load], pt),
        vo2max: parseNum(r[act.vo2], pt),
        hr_zone_s: zones.some((z) => z) ? zones.map((z) => Math.round(z ?? 0)) : null,
      });
    }
    return { kind: 'activities', activities: out, daily: [], skipped, columns: Object.keys(act) };
  }

  const metricCols = Object.keys(dm).filter((k) => k !== 'date');
  if (dm.date && metricCols.length) {
    const by = new Map<string, MappedDaily>();
    let skipped = 0;
    for (const r of rows) {
      const date = parseDate(r[dm.date]);
      if (!date) { skipped++; continue; }
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const d: MappedDaily = { day };
      const n = (k: string) => (dm[k] ? parseNum(r[dm[k]], pt) : null);
      const hrs = (k: string) => {
        if (!dm[k]) return null;
        const raw = r[dm[k]];
        return raw && raw.includes(':') ? parseDuration(raw) : (n(k) == null ? null : n(k)! * 3600);
      };
      const assign = (k: keyof MappedDaily, v: number | null) => { if (v != null) (d as Record<string, unknown>)[k] = v; };
      assign('vo2max', n('vo2max'));
      assign('hrv_night_ms', n('hrv_night_ms'));
      assign('resting_hr', n('resting_hr'));
      assign('sleep_seconds', hrs('sleep_hours'));
      assign('deep_sleep_seconds', hrs('deep_hours'));
      assign('rem_sleep_seconds', hrs('rem_hours'));
      assign('sleep_score', n('sleep_score'));
      assign('spo2_avg', n('spo2_avg'));
      assign('respiration_avg', n('respiration_avg'));
      assign('stress_avg', n('stress_avg'));
      assign('body_battery_high', n('body_battery_high'));
      assign('body_battery_low', n('body_battery_low'));
      if (Object.keys(d).length > 1) by.set(day, { ...by.get(day), ...d });
      else skipped++;
    }
    return { kind: 'daily', activities: [], daily: [...by.values()], skipped, columns: metricCols };
  }
  return { kind: 'unknown', activities: [], daily: [], skipped: rows.length, columns: headers };
}

export const DAILY_TEMPLATE =
  'date,vo2max,hrv_ms,resting_hr,sleep_hours,sleep_score,deep_sleep_hours,rem_sleep_hours,spo2,respiration,stress,body_battery_high,body_battery_low\n' +
  '2026-11-30,52.1,64,49,7.4,82,1.3,1.6,96.5,14.1,24,92,21\n';
