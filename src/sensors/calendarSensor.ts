import { CalendarEvent, StressLevel } from '../types';
import { getSettings } from '../storage/settingsStore';

export interface NextEventInfo {
  minutesUntil: number;
  stressLevel: StressLevel | 'none';
  eventName: string | null;
}

export async function getNextEventInfo(): Promise<NextEventInfo> {
  const settings = await getSettings();
  const now = new Date();
  const dayOfWeek = now.getDay();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  let closest: { minutes: number; stress: StressLevel; name: string } | null =
    null;

  for (const event of settings.events) {
    if (!event.repeatDays.includes(dayOfWeek)) continue;

    const [startH, startM] = event.startTime.split(':').map(Number);
    const eventStartMinutes = startH * 60 + startM;
    const diff = eventStartMinutes - currentMinutes;

    // Only consider future events today
    if (diff > 0) {
      if (!closest || diff < closest.minutes) {
        closest = {
          minutes: diff,
          stress: event.stressLevel,
          name: event.name,
        };
      }
    }
  }

  if (!closest) {
    return {
      minutesUntil: 999,
      stressLevel: 'none',
      eventName: null,
    };
  }

  return {
    minutesUntil: closest.minutes,
    stressLevel: closest.stress,
    eventName: closest.name,
  };
}

export function isEventActive(
  events: CalendarEvent[],
  now: Date
): CalendarEvent | null {
  const dayOfWeek = now.getDay();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  for (const event of events) {
    if (!event.repeatDays.includes(dayOfWeek)) continue;

    const [startH, startM] = event.startTime.split(':').map(Number);
    const [endH, endM] = event.endTime.split(':').map(Number);
    const start = startH * 60 + startM;
    const end = endH * 60 + endM;

    if (currentMinutes >= start && currentMinutes <= end) {
      return event;
    }
  }

  return null;
}
