import type { Dataset } from '../types.ts';
import { analyzeLoad, estimateMaxHr, estimateRestHr } from './load.ts';
import { calibrateRpe, sportsSummary, weeklyLoadBySport } from './sport.ts';
import { analyzeRecovery } from './recovery.ts';
import { analyzePace, analyzeTrainingEffect, analyzeZones } from './training.ts';
import { forecastVo2 } from './vo2.ts';
import { homeCards, raceBasis, racePredictions, recommendations } from './home.ts';

export function analyze(ds: Dataset, asOf: string) {
  const maxHr = estimateMaxHr(ds.activities, ds.maxHr, asOf);
  const restHr = estimateRestHr(ds.daily);
  // RPE estimado pela FC: calibrado com os treinos que têm RPE informado (≥ 10), senão tabela do ACSM
  const rpeCal = calibrateRpe(ds.activities, maxHr, restHr);
  const sports = sportsSummary(ds.activities, asOf, maxHr, restHr, 30, rpeCal);
  const weeklySport = weeklyLoadBySport(ds.activities, asOf, maxHr, restHr, 8, rpeCal);
  const load = analyzeLoad(ds.activities, ds.daily, maxHr, asOf, 120, rpeCal);
  const vo2 = forecastVo2(ds.activities, ds.daily, asOf);
  const zones = analyzeZones(ds.activities, maxHr, asOf);
  const te = analyzeTrainingEffect(ds.activities, asOf, vo2.delta30);
  const pace = analyzePace(ds.activities, maxHr, asOf);
  const recovery = analyzeRecovery(ds.daily, load, asOf);
  const cards = homeCards(ds.activities, ds.daily, asOf);
  const races = racePredictions(ds.activities, ds.daily, vo2, asOf, maxHr);
  const raceInfo = raceBasis(ds.activities, ds.daily, maxHr, asOf);
  const recos = recommendations(ds.activities, asOf, load, recovery, zones, vo2, sports);
  return { maxHr, restHr, rpeCal, load, vo2, zones, te, pace, recovery, cards, races, raceInfo, recos, sports, weeklySport };
}

export type Analysis = ReturnType<typeof analyze>;
