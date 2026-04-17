import AsyncStorage from '@react-native-async-storage/async-storage';
import { NudgeEvent } from '../types';

const LOG_KEY = '@cmht_nudge_log';
const COUNTER_KEY = '@cmht_nudge_counter';

export async function getNudgeLog(): Promise<NudgeEvent[]> {
  const raw = await AsyncStorage.getItem(LOG_KEY);
  if (!raw) return [];
  return JSON.parse(raw);
}

async function getNextId(): Promise<number> {
  const raw = await AsyncStorage.getItem(COUNTER_KEY);
  const next = raw ? parseInt(raw, 10) + 1 : 1;
  await AsyncStorage.setItem(COUNTER_KEY, String(next));
  return next;
}

export async function logNudgeEvent(
  event: Omit<NudgeEvent, 'nudge_id'>
): Promise<NudgeEvent> {
  const log = await getNudgeLog();
  const nudge_id = await getNextId();
  const full: NudgeEvent = { nudge_id, ...event };
  log.push(full);
  await AsyncStorage.setItem(LOG_KEY, JSON.stringify(log));
  return full;
}

export async function updateLastNudgeOutcome(
  nudgeId: number,
  outcome: NudgeEvent['outcome'],
  durationSec: number
): Promise<void> {
  const log = await getNudgeLog();
  const idx = log.findIndex((e) => e.nudge_id === nudgeId);
  if (idx !== -1) {
    log[idx].outcome = outcome;
    log[idx].duration_sec = durationSec;
    await AsyncStorage.setItem(LOG_KEY, JSON.stringify(log));
  }
}

export async function getLogStats(): Promise<{
  total: number;
  completed: number;
  skipped: number;
  stoppedEarly: number;
}> {
  const log = await getNudgeLog();
  return {
    total: log.length,
    completed: log.filter((e) => e.outcome === 'completed').length,
    skipped: log.filter((e) => e.outcome === 'skipped').length,
    stoppedEarly: log.filter((e) => e.outcome === 'stopped_early').length,
  };
}

export async function exportLogAsJSON(): Promise<string> {
  const log = await getNudgeLog();
  return JSON.stringify(log, null, 2);
}
