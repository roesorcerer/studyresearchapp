import { getNudgeLog } from '../storage/logStore';
import { HabitId, LocationId, NudgeEvent, StressLevel } from '../types';
import { CLUSTERING_CONFIG } from './clusteringConfig';

const HOURS_IN_DAY = 24;

type HabitSeries = Record<HabitId, number[]>;

function clampUnit(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function toOutcomeScore(event: NudgeEvent): number {
  if (event.outcome === 'completed') return 1;
  if (event.outcome === 'stopped_early') return 0.5;
  return 0;
}

function buildHourlySeries(
  habitIds: HabitId[],
  events: NudgeEvent[]
): { series: HabitSeries; supports: HabitSeries; totalEvents: number } {
  const sums: HabitSeries = Object.fromEntries(
    habitIds.map((habitId) => [habitId, new Array(HOURS_IN_DAY).fill(0)])
  ) as HabitSeries;

  const weights: HabitSeries = Object.fromEntries(
    habitIds.map((habitId) => [habitId, new Array(HOURS_IN_DAY).fill(0)])
  ) as HabitSeries;

  const nowMs = Date.now();
  let totalEvents = 0;

  for (const event of events) {
    if (!habitIds.includes(event.habit_suggested)) continue;

    const eventMs = new Date(event.timestamp).getTime();
    if (Number.isNaN(eventMs)) continue;

    const ageDays = (nowMs - eventMs) / (24 * 60 * 60 * 1000);
    if (ageDays < 0 || ageDays > CLUSTERING_CONFIG.lookbackDays) continue;

    const eventDate = new Date(eventMs);
    const hour = eventDate.getHours();
    const recencyWeight = Math.pow(
      0.5,
      ageDays / CLUSTERING_CONFIG.recencyHalfLifeDays
    );
    const outcomeScore = toOutcomeScore(event);

    sums[event.habit_suggested][hour] += outcomeScore * recencyWeight;
    weights[event.habit_suggested][hour] += recencyWeight;
    totalEvents += 1;
  }

  const series: HabitSeries = Object.fromEntries(
    habitIds.map((habitId) => [habitId, new Array(HOURS_IN_DAY).fill(0.5)])
  ) as HabitSeries;

  for (const habitId of habitIds) {
    for (let hour = 0; hour < HOURS_IN_DAY; hour += 1) {
      const numerator = sums[habitId][hour] + 0.5;
      const denominator = weights[habitId][hour] + 1;
      series[habitId][hour] = numerator / denominator;
    }

    // Smooth each habit's series to reduce noise for clustering.
    const smoothed = new Array(HOURS_IN_DAY).fill(0);
    for (let hour = 0; hour < HOURS_IN_DAY; hour += 1) {
      const prev = (hour + HOURS_IN_DAY - 1) % HOURS_IN_DAY;
      const next = (hour + 1) % HOURS_IN_DAY;
      smoothed[hour] =
        series[habitId][prev] * 0.2 +
        series[habitId][hour] * 0.6 +
        series[habitId][next] * 0.2;
    }
    series[habitId] = smoothed;
  }

  return { series, supports: weights, totalEvents };
}

function euclideanDistance(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

function meanSeries(vectors: number[][]): number[] {
  if (vectors.length === 0) return new Array(HOURS_IN_DAY).fill(0.5);

  const out = new Array(HOURS_IN_DAY).fill(0);
  for (const vector of vectors) {
    for (let i = 0; i < HOURS_IN_DAY; i += 1) {
      out[i] += vector[i];
    }
  }

  for (let i = 0; i < HOURS_IN_DAY; i += 1) {
    out[i] /= vectors.length;
  }

  return out;
}

function clusterHabits(
  habitIds: HabitId[],
  series: HabitSeries
): {
  membership: Record<HabitId, number>;
  centroids: number[][];
} {
  const k = Math.min(CLUSTERING_CONFIG.maxClusterCount, habitIds.length);
  if (k <= 1) {
    return {
      membership: Object.fromEntries(habitIds.map((id) => [id, 0])) as Record<
        HabitId,
        number
      >,
      centroids: [series[habitIds[0]]],
    };
  }

  let centroids: number[][] = [];
  for (let i = 0; i < k; i += 1) {
    const idx = Math.floor((i * habitIds.length) / k);
    centroids.push([...series[habitIds[idx]]]);
  }

  const membership = Object.fromEntries(
    habitIds.map((id) => [id, 0])
  ) as Record<HabitId, number>;

  for (let iteration = 0; iteration < 6; iteration += 1) {
    for (const habitId of habitIds) {
      let bestCluster = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      const vector = series[habitId];

      for (let c = 0; c < k; c += 1) {
        const distance = euclideanDistance(vector, centroids[c]);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestCluster = c;
        }
      }

      membership[habitId] = bestCluster;
    }

    const grouped: number[][][] = Array.from({ length: k }, () => []);
    for (const habitId of habitIds) {
      grouped[membership[habitId]].push(series[habitId]);
    }

    centroids = centroids.map((currentCentroid, c) => {
      const group = grouped[c];
      return group.length === 0 ? currentCentroid : meanSeries(group);
    });
  }

  return { membership, centroids };
}

function computeContextOutcome(
  habitId: HabitId,
  location: LocationId | 'other',
  eventStress: StressLevel | 'none',
  events: NudgeEvent[]
): { score: number; support: number } {
  let weightedSum = 0;
  let weightedCount = 0;

  for (const event of events) {
    if (event.habit_suggested !== habitId) continue;
    if (event.location !== location || event.event_stress !== eventStress) continue;

    const ageDays =
      (Date.now() - new Date(event.timestamp).getTime()) / (24 * 60 * 60 * 1000);
    if (ageDays < 0 || ageDays > CLUSTERING_CONFIG.lookbackDays) continue;

    const recencyWeight = Math.pow(
      0.5,
      ageDays / CLUSTERING_CONFIG.recencyHalfLifeDays
    );
    weightedSum += toOutcomeScore(event) * recencyWeight;
    weightedCount += recencyWeight;
  }

  if (weightedCount === 0) return { score: 0.5, support: 0 };
  return { score: weightedSum / weightedCount, support: weightedCount };
}

export async function rankHabitsByTimeSeriesClustering(
  habitIds: HabitId[],
  location: LocationId | 'other',
  eventStress: StressLevel | 'none',
  now: Date = new Date()
): Promise<{ habitId: HabitId; score: number }[]> {
  if (habitIds.length === 0) return [];

  const allEvents = await getNudgeLog();
  const { series, supports, totalEvents } = buildHourlySeries(habitIds, allEvents);
  const currentHour = now.getHours();

  // Cold start: preserve fair priors before enough data accumulates.
  if (totalEvents < CLUSTERING_CONFIG.minEventsForPersonalization) {
    return habitIds.map((habitId) => ({ habitId, score: 0.5 }));
  }

  const { membership, centroids } = clusterHabits(habitIds, series);

  return habitIds.map((habitId) => {
    const habitSeries = series[habitId];
    const clusterId = membership[habitId];
    const centroid = centroids[clusterId] ?? habitSeries;

    const hourlyScore = habitSeries[currentHour];
    const clusterScore = centroid[currentHour];
    const hourlySupport = clampUnit(
      supports[habitId][currentHour] / CLUSTERING_CONFIG.hourlySupportTarget
    );
    const temporalScore =
      clusterScore + (hourlyScore - clusterScore) * hourlySupport;

    const context = computeContextOutcome(
      habitId,
      location,
      eventStress,
      allEvents
    );
    const contextSupport = clampUnit(
      context.support / CLUSTERING_CONFIG.contextSupportTarget
    );
    const score =
      temporalScore + (context.score - temporalScore) * contextSupport;

    return { habitId, score };
  });
}
