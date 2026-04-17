import { SensorContext } from '../types';
import { checkConstraintsWithCooldown, ConstraintResult } from './constraints';

export interface NudgeEligibility {
  eligible: boolean;
  reason?: string;
  constraintResult?: ConstraintResult;
}

// Section 1.3: The nudge trigger rule (MVP logic)
// A nudge fires when ALL of the following conditions are true simultaneously:
//
// location != LECTURE_HALL
// AND microphone == INACTIVE
// AND (stationary_minutes >= 30
//      OR work_app_open_minutes >= 60
//      OR work_app_just_closed AND open_was >= 45)
// AND next_event_minutes <= 60
// AND last_nudge_minutes >= 20

export async function evaluateNudgeEligibility(
  context: SensorContext,
  lastNudgeMinutes: number,
  extendedCooldown: boolean
): Promise<NudgeEligibility> {
  // First check hard-coded safety constraints
  const constraintResult = await checkConstraintsWithCooldown(
    context,
    lastNudgeMinutes,
    extendedCooldown
  );

  if (!constraintResult.allowed) {
    return {
      eligible: false,
      reason: constraintResult.reason,
      constraintResult,
    };
  }

  // Never nudge in lecture hall (redundant with constraints, but explicit)
  if (context.location === 'lecture_hall') {
    return { eligible: false, reason: 'In lecture hall' };
  }

  // Never interrupt calls
  if (context.microphoneActive) {
    return { eligible: false, reason: 'Microphone active' };
  }

  // Activity trigger: at least one condition must be true
  const longSit = context.stationaryMinutes >= 30;
  const deepWork = context.appOpenMinutes >= 60;
  const taskCompletion =
    context.workAppJustClosed && context.workAppSessionMinutes >= 45;

  if (!longSit && !deepWork && !taskCompletion) {
    return {
      eligible: false,
      reason: 'No activity trigger (sit/work/task)',
    };
  }

  // Event approaching
  if (context.nextEventMinutes > 60) {
    return {
      eligible: false,
      reason: `Next event in ${context.nextEventMinutes}min (>60)`,
    };
  }

  return { eligible: true };
}

export function buildWhyNowText(context: SensorContext): string {
  const sentences: string[] = [];

  if (context.stationaryMinutes > 0) {
    sentences.push(
      `You've been still for ${context.stationaryMinutes} minutes.`
    );
  }

  if (context.appId !== 'none' && context.appOpenMinutes > 0) {
    const appLabel =
      context.appId === 'pdf_reader'
        ? 'PDF reader'
        : context.appId === 'ide'
          ? 'IDE'
          : context.appId === 'word_processor'
            ? 'Word processor'
            : 'App';
    sentences.push(
      `${appLabel} open for ${formatDuration(context.appOpenMinutes)}.`
    );
  } else if (context.workAppJustClosed) {
    sentences.push(
      `Work app closed after ${formatDuration(context.workAppSessionMinutes)}.`
    );
  }

  if (context.nextEventMinutes <= 60 && context.nextEventMinutes > 0) {
    const stressLabel =
      context.eventStress === 'high'
        ? 'high'
        : context.eventStress === 'med'
          ? 'medium'
          : context.eventStress === 'low'
            ? 'low'
            : null;
    if (stressLabel) {
      sentences.push(
        `You have a ${stressLabel} stress event in ${context.nextEventMinutes} minutes.`
      );
    } else {
      sentences.push(
        `Event coming up in ${context.nextEventMinutes} minutes.`
      );
    }
  }

  if (sentences.length === 0) return 'Manual nudge triggered for testing.';
  return sentences.join(' ');
}

function formatDuration(minutes: number): string {
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${minutes}m`;
}
