// Mapeamento de objetos Garmin -> modelo PaceRest.
// Compartilhado entre o app (importação de JSON do "Exportar seus dados" do Garmin Connect)
// e as Edge Functions (payloads push da Garmin Health/Activity API). Sem dependências.

export interface MappedActivity {
  external_id: string;
  start_time: string;
  sport: string;
  distance_m: number | null;
  duration_s: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  elevation_gain_m: number | null;
  aerobic_te: number | null;
  anaerobic_te: number | null;
  training_load: number | null;
  vo2max: number | null;
  hr_zone_s: number[] | null;
}

export type MappedDaily = { day: string } & Partial<{
  vo2max: number;
  hrv_night_ms: number;
  resting_hr: number;
  sleep_seconds: number;
  deep_sleep_seconds: number;
  rem_sleep_seconds: number;
  light_sleep_seconds: number;
  awake_seconds: number;
  sleep_score: number;
  spo2_avg: number;
  respiration_avg: number;
  stress_avg: number;
  body_battery_high: number;
  body_battery_low: number;
}>;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): number | null => {
  const n = typeof x === 'string' ? Number(x) : x;
  return typeof n === 'number' && isFinite(n) ? n : null;
};
function pick(o: Obj, ...keys: string[]): number | null {
  for (const k of keys) {
    const v = num(o[k]);
    if (v != null) return v;
  }
  return null;
}
const inRange = (v: number | null, lo: number, hi: number) => (v != null && v >= lo && v <= hi ? v : null);
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);

function dayFromEpoch(ms: number, offsetS = 0): string {
  return new Date(ms + offsetS * 1000).toISOString().slice(0, 10);
}

/** Converte distância/duração testando as unidades usadas pelos diferentes formatos Garmin. */
function normalizeDistDur(sport: string, rawDist: number | null, rawDur: number | null, distKey: string, durKey: string) {
  const distM = /InMeters/i.test(distKey) ? [1] : [0.01, 1]; // export GDPR usa cm
  const durS = /InSeconds/i.test(durKey) ? [1] : [0.001, 1]; // export GDPR usa ms
  const running = /run|walk|hik/i.test(sport);
  for (const fd of distM) for (const ft of durS) {
    const d = rawDist == null ? null : rawDist * fd;
    const t = rawDur == null ? null : rawDur * ft;
    if (d == null || t == null || t === 0) return { d, t };
    const v = d / t;
    if (!running || (v > 0.8 && v < 7.5)) return { d, t };
  }
  return { d: rawDist == null ? null : rawDist * distM[0], t: rawDur == null ? null : rawDur * durS[0] };
}

function firstKey(o: Obj, keys: string[]) {
  return keys.find((k) => num(o[k]) != null) ?? keys[0];
}

export function mapActivity(o: Obj): MappedActivity | null {
  const id = o.activityId ?? o.summaryId ?? o.activityUUID;
  const typeRaw = o.activityType ?? o.sportType ?? o.activityTypeDTO;
  const sport = String(isObj(typeRaw) ? typeRaw.typeKey ?? '' : typeRaw ?? '').toLowerCase() || 'other';
  let start: string | null = null;
  const sl = num(o.startTimeGmt) ?? num(o.beginTimestamp);
  const sl2 = num(o.startTimeInSeconds);
  if (sl != null) start = new Date(sl).toISOString();
  else if (sl2 != null) start = new Date(sl2 * 1000).toISOString();
  else if (num(o.startTimeLocal) != null) start = new Date(num(o.startTimeLocal)!).toISOString();
  else if (typeof o.startTimeLocal === 'string') start = new Date(o.startTimeLocal.replace(' ', 'T')).toISOString();
  if (id == null || !start || start === 'Invalid Date') return null;

  const distKey = firstKey(o, ['distanceInMeters', 'distance']);
  const durKey = firstKey(o, ['durationInSeconds', 'duration', 'elapsedDuration', 'movingDuration']);
  const { d, t } = normalizeDistDur(sport, num(o[distKey]), num(o[durKey]), distKey, durKey);

  let zones: number[] | null = null;
  const zs = [1, 2, 3, 4, 5].map((i) => num(o[`hrTimeInZone_${i}`]) ?? 0);
  if (zs.some((x) => x > 0)) {
    const sum = zs.reduce((a, b) => a + b, 0);
    const factor = t && sum > t * 5 ? 0.001 : 1; // ms -> s
    zones = zs.map((x) => Math.round(x * factor));
  }
  const elev = pick(o, 'totalElevationGainInMeters', 'elevationGain');
  return {
    external_id: `garmin-${id}`,
    start_time: start,
    sport,
    distance_m: d == null ? null : Math.round(d),
    duration_s: t == null ? null : Math.round(t),
    avg_hr: inRange(pick(o, 'averageHeartRateInBeatsPerMinute', 'avgHr', 'averageHR'), 30, 250),
    max_hr: inRange(pick(o, 'maxHeartRateInBeatsPerMinute', 'maxHr', 'maxHR'), 30, 250),
    elevation_gain_m: elev == null ? null : Math.round(/InMeters/.test(Object.keys(o).join()) ? elev : elev / 100),
    aerobic_te: inRange(r1(pick(o, 'aerobicTrainingEffect', 'aerobicTE')), 0, 5),
    anaerobic_te: inRange(r1(pick(o, 'anaerobicTrainingEffect', 'anaerobicTE')), 0, 5),
    training_load: inRange(pick(o, 'activityTrainingLoad', 'trainingLoad'), 0, 2000),
    vo2max: inRange(pick(o, 'vO2MaxValue', 'vo2MaxValue', 'vo2Max'), 10, 100),
    hr_zone_s: zones,
  };
}

export function mapDaily(o: Obj): MappedDaily | null {
  const day = typeof o.calendarDate === 'string' ? o.calendarDate.slice(0, 10)
    : isObj(o.calendarDate) && typeof o.calendarDate.date === 'string' ? o.calendarDate.date.slice(0, 10)
    : num(o.calendarDate) != null ? dayFromEpoch(num(o.calendarDate)!) : null;
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const m: MappedDaily = { day };
  const set = <K extends keyof MappedDaily>(k: K, v: number | null) => { if (v != null) (m as Record<string, unknown>)[k] = v; };

  // Wellness / dailies
  set('resting_hr', inRange(pick(o, 'restingHeartRate', 'restingHeartRateInBeatsPerMinute', 'currentDayRestingHeartRate'), 25, 130));
  set('vo2max', inRange(pick(o, 'vo2MaxValue', 'vO2MaxValue', 'vo2MaxPreciseValue'), 10, 100));
  const stress = isObj(o.allDayStress) && Array.isArray(o.allDayStress.aggregatorList)
    ? (o.allDayStress.aggregatorList as Obj[]).find((a) => a.type === 'TOTAL')?.averageStressLevel
    : o.averageStressLevel;
  set('stress_avg', inRange(num(stress), 0, 100));
  if (isObj(o.bodyBattery) && Array.isArray(o.bodyBattery.bodyBatteryStatList)) {
    for (const s of o.bodyBattery.bodyBatteryStatList as Obj[]) {
      if (s.bodyBatteryStatType === 'HIGHEST') set('body_battery_high', inRange(num(s.statsValue), 0, 100));
      if (s.bodyBatteryStatType === 'LOWEST') set('body_battery_low', inRange(num(s.statsValue), 0, 100));
    }
  }
  set('body_battery_high', inRange(pick(o, 'bodyBatteryHighestValue', 'bodyBatteryHigh'), 0, 100));
  set('body_battery_low', inRange(pick(o, 'bodyBatteryLowestValue', 'bodyBatteryLow'), 0, 100));
  if (isObj(o.respiration)) set('respiration_avg', inRange(pick(o.respiration, 'avgSleepRespirationValue', 'avgWakingRespirationValue'), 4, 60));

  // Sono
  const deep = pick(o, 'deepSleepSeconds', 'deepSleepDurationInSeconds');
  const light = pick(o, 'lightSleepSeconds', 'lightSleepDurationInSeconds');
  const rem = pick(o, 'remSleepSeconds', 'remSleepInSeconds', 'remSleepDurationInSeconds');
  const awake = pick(o, 'awakeSleepSeconds', 'awakeDurationInSeconds');
  set('deep_sleep_seconds', deep); set('light_sleep_seconds', light); set('rem_sleep_seconds', rem); set('awake_seconds', awake);
  const total = pick(o, 'sleepTimeSeconds') ?? (deep != null || light != null || rem != null ? (deep ?? 0) + (light ?? 0) + (rem ?? 0) : null);
  set('sleep_seconds', inRange(total, 0, 86400));
  const score = isObj(o.sleepScores) ? (isObj(o.sleepScores.overall) ? o.sleepScores.overall.value : o.sleepScores.overallScore) : o.overallSleepScore;
  set('sleep_score', inRange(num(isObj(score) ? (score as Obj).value : score), 0, 100));
  if (isObj(o.spo2SleepSummary)) set('spo2_avg', inRange(num(o.spo2SleepSummary.averageSPO2), 50, 100));
  set('spo2_avg', inRange(pick(o, 'averageSpO2', 'averageSpo2', 'avgSpo2'), 50, 100));
  set('respiration_avg', inRange(pick(o, 'averageRespiration', 'avgSleepRespirationValue', 'avgWakingRespirationValue', 'avgBreathsPerMinute'), 4, 60));

  // VFC (HRV)
  const hrvSummary = isObj(o.hrvSummary) ? o.hrvSummary : o;
  set('hrv_night_ms', inRange(pick(hrvSummary, 'lastNightAvg', 'lastNightAverage', 'hrvValue', 'overnightHrv'), 5, 300));
  // healthStatusData: { metrics: [{type:'HRV', value}] }
  if (Array.isArray(o.metrics)) {
    for (const mt of o.metrics as Obj[]) {
      if (mt.type === 'HRV') set('hrv_night_ms', inRange(num(mt.value), 5, 300));
      if (mt.type === 'HR') set('resting_hr', inRange(num(mt.value), 25, 130));
      if (mt.type === 'SPO2') set('spo2_avg', inRange(num(mt.value), 50, 100));
      if (mt.type === 'RESPIRATION') set('respiration_avg', inRange(num(mt.value), 4, 60));
    }
  }
  return Object.keys(m).length > 1 ? m : null;
}

/** Percorre um JSON arbitrário do Garmin e extrai atividades e métricas diárias. */
export function extractGarmin(json: unknown, maxNodes = 500_000): { activities: MappedActivity[]; daily: MappedDaily[] } {
  const activities: MappedActivity[] = [];
  const dailyBy = new Map<string, MappedDaily>();
  const stack: unknown[] = [json];
  let visited = 0;
  while (stack.length && visited++ < maxNodes) {
    const x = stack.pop();
    if (Array.isArray(x)) { for (const y of x) stack.push(y); continue; }
    if (!isObj(x)) continue;
    const looksActivity = (x.activityId != null || x.summaryId != null) && (x.activityType != null || x.sportType != null) && (x.distance != null || x.duration != null || x.durationInSeconds != null);
    if (looksActivity) {
      const a = mapActivity(x);
      if (a) activities.push(a);
      continue;
    }
    if (x.calendarDate != null) {
      const d = mapDaily(x);
      if (d) dailyBy.set(d.day, { ...dailyBy.get(d.day), ...d });
    }
    for (const v of Object.values(x)) if (typeof v === 'object' && v !== null) stack.push(v);
  }
  return { activities, daily: [...dailyBy.values()] };
}
