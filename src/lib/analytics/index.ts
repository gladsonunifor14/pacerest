import type { Dataset } from '../types';
import { analyzeLoad, estimateMaxHr } from './load';
import { analyzeRecovery } from './recovery';
import { analyzePace, analyzeTrainingEffect, analyzeZones } from './training';
import { forecastVo2 } from './vo2';
import { homeCards, racePredictions, recommendations } from './home';

export function analyze(ds: Dataset, asOf: string) {
  const maxHr = estimateMaxHr(ds.activities, ds.maxHr);
  const load = analyzeLoad(ds.activities, ds.daily, maxHr, asOf);
  const vo2 = forecastVo2(ds.activities, ds.daily, asOf);
  const zones = analyzeZones(ds.activities, maxHr, asOf);
  const te = analyzeTrainingEffect(ds.activities, asOf, vo2.delta30);
  const pace = analyzePace(ds.activities, maxHr, asOf);
  const recovery = analyzeRecovery(ds.daily, load, asOf);
  const cards = homeCards(ds.activities, ds.daily, asOf);
  const races = racePredictions(ds.activities, ds.daily, vo2, asOf);
  const recos = recommendations(ds.activities, asOf, load, recovery, zones, vo2);
  return { maxHr, load, vo2, zones, te, pace, recovery, cards, races, recos };
}

export type Analysis = ReturnType<typeof analyze>;
