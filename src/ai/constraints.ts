import { SensorContext, CalendarEvent } from '../types';
import { getSettings } from '../storage/settingsStore';

// Hard-coded safety constraints (Section 1.6)
// These rules cannot be overridden by recommendation logic.

export interface ConstraintResult {
  allowed: boolean;
  reason?: string;
}

export async function checkConstraints(
  context: SensorContext,
  lastNudgeMinutes: number
): Promise<ConstraintResult> {
  const settings = await getSettings();

  // ALWAYS suppress all nudges if DND is on
  if (settings.doNotDisturb) {
    return { allowed: false, reason: 'Do Not Disturb is active' };
  }

  // NEVER fire a nudge between 10:00 PM and 7:00 AM
  const now = new Date();
  const hour = now.getHours();
  if (hour >= 22 || hour < 7) {
    return { allowed: false, reason: 'Quiet hours (10 PM – 7 AM)' };
  }

  // NEVER fire a nudge if the GPS location is LECTURE_HALL
  // and the calendar shows a scheduled class is active (±5 minute buffer)
  if (context.location === 'lecture_hall') {
    const activeClass = isClassActive(settings.events, now);
    if (activeClass) {
      return { allowed: false, reason: 'In lecture hall during class' };
    }
  }

  // NEVER fire a nudge if the device microphone is active
  if (context.microphoneActive) {
    return { allowed: false, reason: 'Microphone is active' };
  }

  // NEVER fire more than one nudge per 20 minutes
  if (lastNudgeMinutes < 20) {
    return { allowed: false, reason: `Cooldown: ${20 - lastNudgeMinutes}min remaining` };
  }

  return { allowed: true };
}

export async function checkConstraintsWithCooldown(
  context: SensorContext,
  lastNudgeMinutes: number,
  extendedCooldown: boolean
): Promise<ConstraintResult> {
  const settings = await getSettings();

  if (settings.doNotDisturb) {
    return { allowed: false, reason: 'Do Not Disturb is active' };
  }

  const now = new Date();
  const hour = now.getHours();
  if (hour >= 22 || hour < 7) {
    return { allowed: false, reason: 'Quiet hours (10 PM – 7 AM)' };
  }

  if (context.location === 'lecture_hall') {
    const activeClass = isClassActive(settings.events, now);
    if (activeClass) {
      return { allowed: false, reason: 'In lecture hall during class' };
    }
  }

  if (context.microphoneActive) {
    return { allowed: false, reason: 'Microphone is active' };
  }

  // Extended cooldown: 40 min if dismissed while moving, otherwise 20 min
  const cooldownMinutes = extendedCooldown ? 40 : 20;
  if (lastNudgeMinutes < cooldownMinutes) {
    return {
      allowed: false,
      reason: `Cooldown: ${cooldownMinutes - lastNudgeMinutes}min remaining`,
    };
  }

  return { allowed: true };
}

function isClassActive(events: CalendarEvent[], now: Date): boolean {
  const dayOfWeek = now.getDay();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const buffer = 5; // ±5 minute buffer

  return events.some((event) => {
    if (!event.repeatDays.includes(dayOfWeek)) return false;
    if (event.locationTag !== 'lecture_hall') return false;

    const [startH, startM] = event.startTime.split(':').map(Number);
    const [endH, endM] = event.endTime.split(':').map(Number);
    const startMinutes = startH * 60 + startM - buffer;
    const endMinutes = endH * 60 + endM + buffer;

    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  });
}
