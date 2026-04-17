// ─── Habit Types ───

export type HabitId =
  | 'box_breathing'
  | 'neck_stretch'
  | 'mindful_sip'
  | 'two_min_walk'
  | 'eye_rest';

export interface Habit {
  id: HabitId;
  name: string;
  emoji: string;
  durationSec: number;
  phases?: HabitPhase[];
}

export interface HabitPhase {
  label: string;
  durationSec: number;
}

// ─── Location Types ───

export type LocationId = 'library' | 'cafe' | 'lecture_hall' | 'other';

export interface Geofence {
  id: LocationId;
  lat: number;
  lng: number;
  radius: number;
}

// ─── Calendar / Event Types ───

export type StressLevel = 'high' | 'med' | 'low';

export interface CalendarEvent {
  id: string;
  name: string;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  repeatDays: number[]; // 0=Sun, 1=Mon, ...6=Sat
  locationTag?: LocationId;
  stressLevel: StressLevel;
}

// ─── Sensor Context ───

export type AppId = 'pdf_reader' | 'ide' | 'word_processor' | 'none';

export interface SensorContext {
  location: LocationId;
  stationaryMinutes: number;
  appId: AppId;
  appOpenMinutes: number;
  workAppJustClosed: boolean;
  workAppSessionMinutes: number;
  nextEventMinutes: number;
  eventStress: StressLevel | 'none';
  microphoneActive: boolean;
  isMoving: boolean;
}

// ─── Nudge Log Types ───

export type NudgeOutcome = 'completed' | 'skipped' | 'stopped_early';

export interface NudgeEvent {
  nudge_id: number;
  timestamp: string; // ISO 8601
  location: LocationId | 'other';
  stationary_min: number;
  app_id: AppId;
  app_open_min: number;
  next_event_min: number;
  event_stress: StressLevel | 'none';
  habit_suggested: HabitId;
  outcome: NudgeOutcome;
  duration_sec: number;
}

// ─── Settings Types ───

export interface AppSettings {
  selectedHabits: HabitId[];
  events: CalendarEvent[];
  pssBaselineComplete: boolean;
  barriersComplete: boolean;
  pssHandoffTimestamp: string | null;
  doNotDisturb: boolean;
  onboardingComplete: boolean;
}

// ─── Suppression Types ───

export interface SuppressionState {
  consecutiveDismissals: Record<string, number>; // key: `${habitId}_${location}`
  suppressedToday: Record<string, boolean>;       // key: `${habitId}_${location}`
  lastResetDate: string; // ISO date
  extendedCooldown: boolean;
}
