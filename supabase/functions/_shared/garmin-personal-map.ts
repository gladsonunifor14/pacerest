// Mapeamento das respostas da Garmin Connect Personal API -> modelo PaceRest.
// Campos e unidades conforme a especificação OpenAPI oficial (Personal API 1.0.0):
//   SummarizedActivityDTO: distance (m), duration (s), averageHR/maxHR (bpm), hrTimeInZone_N (s),
//                          startTimeGMT "yyyy-MM-dd HH:mm:ss" (UTC, sem sufixo).
//   UserDailySummaryV2DTO, DailySleepDTO, HrvSummaryDTO, MaxMetDTO.
// Sem dependências: usado pela Edge Function (Deno) e pelos testes (Vitest).
import type { MappedActivity, MappedDaily } from './garmin-types.ts';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): number | null => (typeof x === 'number' && isFinite(x) ? x : null);
const within = (v: number | null, lo: number, hi: number) => (v != null && v >= lo && v <= hi ? v : null);
const r1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10);
const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * Lê a resposta do endpoint de token. Segundo o cliente oficial da Garmin
 * (garmin/connect-personal-api-python, auth.py), o corpo é o JWT em TEXTO PURO.
 * Aceita também JSON com access_token/accessToken por robustez. Retorna null se não houver um JWT.
 */
export function parseTokenResponse(text: string): string | null {
  let t = text.trim();
  if (t.startsWith('{')) {
    try {
      const o = JSON.parse(t) as Obj;
      const v = o.access_token ?? o.accessToken ?? o.token;
      t = typeof v === 'string' ? v.trim() : '';
    } catch { return null; }
  }
  if (t.startsWith('"') && t.endsWith('"')) t = t.slice(1, -1);
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(t) ? t : null;
}

/** Corpo de resposta da API: vazio -> null; JSON inválido -> null (sem expor o conteúdo em erros/logs). */
export function parseJsonBody(text: string): unknown {
  if (!text.trim()) return null;
  try { return JSON.parse(text); } catch { return undefined; }
}

/** "2026-11-20 09:30:00" (UTC) -> ISO */
export function gmtToIso(s: unknown): string | null {
  if (typeof s !== 'string') return null;
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}Z`);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

export function mapPersonalActivity(a: Obj): MappedActivity | null {
  const id = num(a.activityId);
  const start = gmtToIso(a.startTimeGMT);
  if (id == null || !start) return null;
  const type = isObj(a.activityType) && typeof a.activityType.typeKey === 'string' ? a.activityType.typeKey : 'other';
  const zones = [1, 2, 3, 4, 5].map((i) => num(a[`hrTimeInZone_${i}`]) ?? 0);
  return {
    external_id: `garmin-${id}`,
    start_time: start,
    sport: type.toLowerCase(),
    distance_m: within(num(a.distance), 0, 1_000_000),
    duration_s: within(num(a.duration), 0, 7 * 86400),
    avg_hr: within(num(a.averageHR), 30, 250) == null ? null : Math.round(num(a.averageHR)!),
    max_hr: within(num(a.maxHR), 30, 250) == null ? null : Math.round(num(a.maxHR)!),
    elevation_gain_m: within(num(a.elevationGain), -1000, 20000),
    aerobic_te: within(r1(num(a.aerobicTrainingEffect)), 0, 5),
    anaerobic_te: within(r1(num(a.anaerobicTrainingEffect)), 0, 5),
    training_load: within(num(a.activityTrainingLoad), 0, 5000),
    vo2max: within(num(a.vO2MaxValue), 10, 100),
    hr_zone_s: zones.some((z) => z > 0) ? zones.map((z) => Math.round(z)) : null,
  };
}

/**
 * GET /activity-service/activity/{activityId} -> ActivitySummaryDTO.
 * A carga de treino oficial fica em summaryDTO.activityTrainingLoad (a lista de atividades não a traz).
 */
export function extractDetailTrainingLoad(detail: unknown): number | null {
  if (!isObj(detail) || !isObj(detail.summaryDTO)) return null;
  const v = within(num(detail.summaryDTO.activityTrainingLoad), 0, 5000);
  return v == null ? null : Math.round(v * 10) / 10;
}

/**
 * RPE registrado no relógio (summaryDTO.directWorkoutRpe, confirmado na resposta real do detalhe).
 * A Garmin guarda a escala 1–10 multiplicada por 10 (10..100); aceita também 1..10.
 */
export function extractDetailRpe(detail: unknown): number | null {
  if (!isObj(detail) || !isObj(detail.summaryDTO)) return null;
  const raw = num(detail.summaryDTO.directWorkoutRpe);
  if (raw == null || raw <= 0) return null;
  const v = Math.round(raw > 10 ? raw / 10 : raw);
  return v >= 1 && v <= 10 ? v : null;
}

/**
 * Diagnóstico de formato: devolve só NOMES de campos (nunca valores) do detalhe da atividade,
 * incluindo os caminhos de qualquer campo cujo nome contenha "load", para localizar a carga de treino.
 */
export function describeDetailShape(detail: unknown): { top: string[]; summary: string[]; loadPaths: string[] } {
  const top = isObj(detail) ? Object.keys(detail).slice(0, 60) : [Array.isArray(detail) ? 'array' : typeof detail];
  const summary = isObj(detail) && isObj(detail.summaryDTO) ? Object.keys(detail.summaryDTO).slice(0, 120) : [];
  const loadPaths: string[] = [];
  const walk = (x: unknown, path: string, depth: number) => {
    if (depth > 4 || loadPaths.length >= 20) return;
    if (Array.isArray(x)) { if (x.length) walk(x[0], `${path}[0]`, depth + 1); return; }
    if (!isObj(x)) return;
    for (const [k, v] of Object.entries(x)) {
      const p = path ? `${path}.${k}` : k;
      if (/load/i.test(k)) loadPaths.push(`${p}:${v === null ? 'null' : typeof v}`);
      walk(v, p, depth + 1);
    }
  };
  walk(detail, '', 0);
  return { top, summary, loadPaths };
}

/**
 * Agrupa linhas para upsert de modo que campos nulos NÃO sobrescrevam valores já gravados
 * (ex.: a carga oficial obtida pelo detalhe). Num upsert do PostgREST, as colunas atualizadas são
 * as chaves do lote; por isso cada lote tem um conjunto uniforme de chaves sem os campos nulos.
 */
export function groupForUpsert<T extends Record<string, unknown>>(rows: T[], omitWhenNull: string[]): Record<string, unknown>[][] {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) {
    const row: Record<string, unknown> = { ...r };
    for (const k of omitWhenNull) if (row[k] == null) delete row[k];
    const sig = Object.keys(row).sort().join(',');
    groups.set(sig, [...(groups.get(sig) ?? []), row]);
  }
  return [...groups.values()];
}

/** Acumula métricas por dia sem sobrescrever valores já definidos por fonte mais específica. */
export class DailyAccumulator {
  private byDay = new Map<string, MappedDaily>();

  private set(day: string, k: keyof MappedDaily, v: number | null, override = false) {
    if (v == null) return;
    const row = this.byDay.get(day) ?? { day };
    const cur = (row as Record<string, unknown>)[k];
    if (cur == null || override) (row as Record<string, unknown>)[k] = v;
    this.byDay.set(day, row);
  }

  /** GET /usersummary-service/v2/dailysummaries -> { data: UserDailySummaryV2DTO[] } */
  addDailySummaries(body: unknown) {
    const list = isObj(body) && Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : [];
    for (const d of list as Obj[]) {
      if (!isDay(d.calendarDate)) continue;
      const day = d.calendarDate;
      const hr = isObj(d.heartRate) ? d.heartRate : {};
      const st = isObj(d.stress) ? d.stress : {};
      const bb = isObj(d.bodyBattery) ? d.bodyBattery : {};
      const rs = isObj(d.respiration) ? d.respiration : {};
      const ox = isObj(d.pulseOx) ? d.pulseOx : {};
      this.set(day, 'resting_hr', within(num(hr.restingValue), 25, 130));
      this.set(day, 'stress_avg', within(num(st.avgLevel), 0, 100)); // valores negativos = sem dado
      this.set(day, 'body_battery_high', within(num(bb.maxValue), 0, 100));
      this.set(day, 'body_battery_low', within(num(bb.minValue), 0, 100));
      // respiração e SpO2 do dia todo só entram se o sono não trouxer o valor noturno
      this.set(day, 'respiration_avg', within(num(rs.avgValue), 4, 60));
      this.set(day, 'spo2_avg', within(num(ox.avgValue), 50, 100));
    }
  }

  /** GET /sleep-service/sleep/dailySleepSummariesByDate -> DailySleepDTO[] */
  addSleep(body: unknown) {
    for (const s of (Array.isArray(body) ? body : []) as Obj[]) {
      if (!isDay(s.calendarDate)) continue;
      const day = s.calendarDate;
      this.set(day, 'sleep_seconds', within(num(s.sleepTimeSeconds), 0, 86400), true);
      this.set(day, 'deep_sleep_seconds', within(num(s.deepSleepSeconds), 0, 86400), true);
      this.set(day, 'light_sleep_seconds', within(num(s.lightSleepSeconds), 0, 86400), true);
      this.set(day, 'rem_sleep_seconds', within(num(s.remSleepSeconds), 0, 86400), true);
      this.set(day, 'awake_seconds', within(num(s.awakeSleepSeconds), 0, 86400), true);
      // valores noturnos têm prioridade sobre a média do dia
      this.set(day, 'spo2_avg', within(r1(num(s.averageSpO2Value)), 50, 100), true);
      this.set(day, 'respiration_avg', within(r1(num(s.averageRespirationValue)), 4, 60), true);
      const scores = isObj(s.sleepScores) ? s.sleepScores : {};
      const overall = isObj(scores.overall) ? scores.overall : {};
      this.set(day, 'sleep_score', within(num(overall.value), 0, 100), true);
    }
  }

  /** GET /hrv-service/hrv/daily/{from}/{to} -> { hrvSummaries: HrvSummaryDTO[] } */
  addHrv(body: unknown) {
    const list = isObj(body) && Array.isArray(body.hrvSummaries) ? body.hrvSummaries : [];
    for (const h of list as Obj[]) {
      if (isDay(h.calendarDate)) this.set(h.calendarDate, 'hrv_night_ms', within(num(h.lastNightAvg), 5, 300), true);
    }
  }

  /** GET /metrics-service/metrics/maxmet/daily/{start}/{end} -> MaxMetDTO[] ({ generic: VO2MaxDTO }) */
  addMaxMet(body: unknown) {
    for (const m of (Array.isArray(body) ? body : []) as Obj[]) {
      const g = isObj(m.generic) ? m.generic : null;
      if (!g || !isDay(g.calendarDate)) continue;
      const v = num(g.vo2MaxPreciseValue) ?? num(g.vo2MaxValue);
      this.set(g.calendarDate, 'vo2max', within(r1(v), 10, 100), true);
    }
  }

  rows(): MappedDaily[] {
    return [...this.byDay.values()].filter((r) => Object.keys(r).length > 1).sort((a, b) => a.day.localeCompare(b.day));
  }
}

/** Divide [start, end] (YYYY-MM-DD, inclusivo) em janelas de até `days` dias. */
export function dateWindows(start: string, end: string, days: number): [string, string][] {
  const out: [string, string][] = [];
  const d0 = new Date(`${start}T00:00:00Z`);
  const dEnd = new Date(`${end}T00:00:00Z`);
  for (let s = d0; s <= dEnd; ) {
    const e = new Date(s.getTime() + (days - 1) * 86_400_000);
    const ee = e > dEnd ? dEnd : e;
    out.push([s.toISOString().slice(0, 10), ee.toISOString().slice(0, 10)]);
    s = new Date(ee.getTime() + 86_400_000);
  }
  return out;
}
