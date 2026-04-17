import AsyncStorage from '@react-native-async-storage/async-storage';
import { HabitId, LocationId, SuppressionState } from '../types';

const SUPPRESSION_KEY = '@cmht_suppression';

const DEFAULT_STATE: SuppressionState = {
  consecutiveDismissals: {},
  suppressedToday: {},
  lastResetDate: new Date().toISOString().split('T')[0],
  extendedCooldown: false,
};

async function getState(): Promise<SuppressionState> {
  const raw = await AsyncStorage.getItem(SUPPRESSION_KEY);
  if (!raw) return { ...DEFAULT_STATE };
  const state: SuppressionState = JSON.parse(raw);

  // Reset at midnight
  const today = new Date().toISOString().split('T')[0];
  if (state.lastResetDate !== today) {
    state.suppressedToday = {};
    state.consecutiveDismissals = {};
    state.lastResetDate = today;
    state.extendedCooldown = false;
    await saveState(state);
  }

  return state;
}

async function saveState(state: SuppressionState): Promise<void> {
  await AsyncStorage.setItem(SUPPRESSION_KEY, JSON.stringify(state));
}

function makeKey(habitId: HabitId, location: LocationId | 'other'): string {
  return `${habitId}_${location}`;
}

// Section 1.5: If a participant dismisses the same habit 3 times in a row
// in the same location, that habit is temporarily suppressed at that location
// for the remainder of the day.
export async function recordDismissalForSuppression(
  habitId: HabitId,
  location: LocationId | 'other',
  isMoving: boolean
): Promise<void> {
  const state = await getState();
  const key = makeKey(habitId, location);

  const count = (state.consecutiveDismissals[key] || 0) + 1;
  state.consecutiveDismissals[key] = count;

  if (count >= 3) {
    state.suppressedToday[key] = true;
  }

  // Section 1.5: If a nudge is dismissed while the accelerometer shows the
  // device is moving, the cooldown period is extended to 40 minutes.
  if (isMoving) {
    state.extendedCooldown = true;
  }

  await saveState(state);
}

export async function resetConsecutiveDismissals(
  habitId: HabitId,
  location: LocationId | 'other'
): Promise<void> {
  const state = await getState();
  const key = makeKey(habitId, location);
  state.consecutiveDismissals[key] = 0;
  await saveState(state);
}

export async function getSuppressedHabits(
  location: LocationId | 'other'
): Promise<HabitId[]> {
  const state = await getState();
  const suppressed: HabitId[] = [];
  for (const [key, isSuppressed] of Object.entries(state.suppressedToday)) {
    if (isSuppressed && key.endsWith(`_${location}`)) {
      const habitId = key.replace(`_${location}`, '') as HabitId;
      suppressed.push(habitId);
    }
  }
  return suppressed;
}

export async function isExtendedCooldown(): Promise<boolean> {
  const state = await getState();
  return state.extendedCooldown;
}
