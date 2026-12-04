import type { Dataset } from '../types.ts';
import { analyzeLoad, estimateMaxHr, estimateRestHr } from './load.ts';
import { sportsSummary, weeklyLoadBySport } from './sport.ts';
import { analyzeRecovery } from './recovery.ts';
import { analyzePace, analyzeTrainingEffect, analyzeZones } from './training.ts';
import { forecastVo2 } from './vo2.ts';
import { homeCards, racePredictions, recommendations } from './home.ts';

export function analyze(ds: Dataset, asOf: string) {
  const maxHr = estimateMaxHr(ds.activities, ds.maxHr);
  const restHr = estimateRestHr(ds.daily);
  const sports = sportsSummary(ds.activities, asOf, maxHr, restHr);
  const weeklySport = weeklyLoadBySport(ds.activities, asOf, maxHr, restHr);
  const load = analyzeLoad(ds.activities, ds.daily, maxHr, asOf);
  const vo2 = forecastVo2(ds.activities, ds.daily, asOf);
  const zones = analyzeZones(ds.activities, maxHr, asOf);
  const te = analyzeTrainingEffect(ds.activities, asOf, vo2.delta30);
  const pace = analyzePace(ds.activities, maxHr, asOf);
  const recovery = analyzeRecovery(ds.daily, load, asOf);
  const cards = homeCards(ds.activities, ds.daily, asOf);
  const races = racePredictions(ds.activities, ds.daily, vo2, asOf);
  const recos = recommendations(ds.activities, asOf, load, recovery, zones, vo2, sports);
  return { maxHr, restHr, load, vo2, zones, te, pace, recovery, cards, races, recos, sports, weeklySport };
}

export type Analysis = ReturnType<typeof analyze>;
