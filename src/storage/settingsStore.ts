import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppSettings, CalendarEvent, HabitId } from '../types';

const SETTINGS_KEY = '@cmht_settings';

const DEFAULT_SETTINGS: AppSettings = {
  selectedHabits: [],
  events: [],
  pssBaselineComplete: false,
  barriersComplete: false,
  pssHandoffTimestamp: null,
  doNotDisturb: false,
  onboardingComplete: false,
};

export async function getSettings(): Promise<AppSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function updateSettings(
  partial: Partial<AppSettings>
): Promise<AppSettings> {
  const current = await getSettings();
  const updated = { ...current, ...partial };
  await saveSettings(updated);
  return updated;
}

export async function setSelectedHabits(habits: HabitId[]): Promise<void> {
  await updateSettings({ selectedHabits: habits });
}

export async function addEvent(event: CalendarEvent): Promise<void> {
  const settings = await getSettings();
  settings.events.push(event);
  await saveSettings(settings);
}

export async function updateEvent(event: CalendarEvent): Promise<void> {
  const settings = await getSettings();
  settings.events = settings.events.map((e) =>
    e.id === event.id ? event : e
  );
  await saveSettings(settings);
}

export async function removeEvent(eventId: string): Promise<void> {
  const settings = await getSettings();
  settings.events = settings.events.filter((e) => e.id !== eventId);
  await saveSettings(settings);
}

export async function clearAllData(): Promise<void> {
  await AsyncStorage.removeItem(SETTINGS_KEY);
}
