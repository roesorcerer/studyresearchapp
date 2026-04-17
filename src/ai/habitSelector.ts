import { rankHabitsByTimeSeriesClustering } from './timeSeriesClusterSelector';
import { HabitId, LocationId, StressLevel } from '../types';
import { HABITS } from '../constants/habits';

export interface HabitRanking {
  primary: HabitId;
  alternatives: HabitId[];
}

export async function selectHabit(
  availableHabits: HabitId[],
  location: LocationId | 'other',
  eventStress: StressLevel | 'none',
  suppressedHabits: HabitId[] = []
): Promise<HabitRanking | null> {
  const eligible = availableHabits.filter(
    (h) => !suppressedHabits.includes(h)
  );

  if (eligible.length === 0) return null;

  const scored = await rankHabitsByTimeSeriesClustering(
    eligible,
    location,
    eventStress
  );

  // Sort by score descending. On ties, prefer shortest habit (lowest friction).
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aDur = HABITS.find((h) => h.id === a.habitId)?.durationSec ?? 999;
    const bDur = HABITS.find((h) => h.id === b.habitId)?.durationSec ?? 999;
    return aDur - bDur;
  });

  return {
    primary: scored[0].habitId,
    alternatives: scored.slice(1, 3).map((s) => s.habitId),
  };
}
