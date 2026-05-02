import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import Constants from 'expo-constants';
import { SensorContext, LocationId } from '../types';
import { evaluateNudgeEligibility } from '../ai/nudgeEngine';
import { selectHabit } from '../ai/habitSelector';
import { getSuppressedHabits, isExtendedCooldown } from '../ai/suppressionManager';
import { getCurrentLocation, setCurrentLocation } from '../sensors/locationSensor';
import { getStationaryMinutes, getIsMoving } from '../sensors/motionSensor';
import {
  getCurrentAppId,
  getAppOpenMinutes,
  getWorkAppJustClosed,
  getWorkAppSessionMinutes,
} from '../sensors/appUsageSensor';
import { getNextEventInfo } from '../sensors/calendarSensor';
import { getSettings } from '../storage/settingsStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateNudgeMessage, getGeminiApiKey } from '../ai/geminiMessageGenerator';

// ─── Task Names ───

/** Geofence transitions — primary trigger on iOS (reliable) */
export const GEOFENCE_TASK = 'CMHT_GEOFENCE_TASK';

/** Background location updates — ~5 min wakeup via deferredUpdatesInterval (reliable on iOS) */
export const LOCATION_UPDATE_TASK = 'CMHT_LOCATION_UPDATE';

/** BackgroundFetch — low-priority fallback (iOS controls timing, 15–30+ min) */
export const BACKGROUND_FETCH_TASK = 'CMHT_BACKGROUND_FETCH';

/** Identifier for the pre-scheduled "next check" notification */
const NEXT_CHECK_NOTIFICATION_ID = 'cmht_next_check';

const LAST_NUDGE_TIME_KEY = '@cmht_last_nudge_time';
const NUDGE_EVAL_INTERVAL_SEC = 300; // 5 minutes

// ─── Expo Go detection ───

function isExpoGo(): boolean {
  return Constants.executionEnvironment === 'storeClient';
}

async function getNotifications() {
  return await import('expo-notifications');
}

// ─── Last-nudge tracking ───

export async function getLastNudgeMinutes(): Promise<number> {
  const raw = await AsyncStorage.getItem(LAST_NUDGE_TIME_KEY);
  if (!raw) return 999;
  const lastTime = new Date(raw).getTime();
  const now = Date.now();
  return Math.floor((now - lastTime) / 60000);
}

export async function setLastNudgeTime(): Promise<void> {
  await AsyncStorage.setItem(LAST_NUDGE_TIME_KEY, new Date().toISOString());
}

// ─── Sensor context builder ───

export async function buildSensorContext(): Promise<SensorContext> {
  const nextEvent = await getNextEventInfo();

  return {
    location: getCurrentLocation(),
    stationaryMinutes: getStationaryMinutes(),
    appId: getCurrentAppId(),
    appOpenMinutes: getAppOpenMinutes(),
    workAppJustClosed: getWorkAppJustClosed(),
    workAppSessionMinutes: getWorkAppSessionMinutes(),
    nextEventMinutes: nextEvent.minutesUntil,
    eventStress: nextEvent.stressLevel,
    microphoneActive: false,
    isMoving: getIsMoving(),
  };
}

// ─── Core nudge evaluation (shared by all triggers) ───

async function runNudgeEvaluation(source: string): Promise<void> {
  try {
    const settings = await getSettings();
    if (!settings.onboardingComplete || settings.selectedHabits.length === 0) {
      return;
    }

    const context = await buildSensorContext();
    const lastNudgeMin = await getLastNudgeMinutes();
    const extCooldown = await isExtendedCooldown();

    const eligibility = await evaluateNudgeEligibility(
      context,
      lastNudgeMin,
      extCooldown
    );

    if (!eligibility.eligible) {
      // Still schedule the next check even if ineligible now
      await scheduleNextCheck();
      return;
    }

    const suppressed = await getSuppressedHabits(context.location);
    const ranking = await selectHabit(
      settings.selectedHabits,
      context.location,
      context.eventStress,
      suppressed
    );

    if (!ranking) {
      await scheduleNextCheck();
      return;
    }

    // Fire the nudge notification
    if (!isExpoGo()) {
      const Notifications = await getNotifications();

      // Generate an AI-tailored message; falls back to static text on any error.
      const geminiApiKey = getGeminiApiKey();
      const message = await generateNudgeMessage(
        ranking.primary,
        context,
        geminiApiKey
      );

      await Notifications.scheduleNotificationAsync({
        content: {
          title: message.title,
          body: message.body,
          data: {
            habitId: ranking.primary,
            alternatives: ranking.alternatives,
            context: JSON.stringify(context),
          },
          sound: false,
        },
        trigger: null, // immediate
      });
    }

    await setLastNudgeTime();
    await scheduleNextCheck();
  } catch (error) {
    console.error(`[CMHT] Nudge evaluation error (${source}):`, error);
    // Ensure the chain continues even on error
    await scheduleNextCheck();
  }
}

// ─── Trigger 4: Pre-scheduled notification for next check ───
// Schedules a silent local notification N seconds from now.
// When it fires and the user has the app in foreground, the notification
// handler runs runNudgeEvaluation. When backgrounded, it serves as a
// wakeup hint that pairs with BackgroundFetch.

async function scheduleNextCheck(): Promise<void> {
  if (isExpoGo()) return;

  try {
    const Notifications = await getNotifications();

    // Cancel any existing scheduled check to avoid duplicates
    await Notifications.cancelScheduledNotificationAsync(NEXT_CHECK_NOTIFICATION_ID)
      .catch(() => {}); // ignore if none exists

    await Notifications.scheduleNotificationAsync({
      identifier: NEXT_CHECK_NOTIFICATION_ID,
      content: {
        // Silent — no user-visible alert. On iOS the notification handler
        // will still fire and we re-evaluate there.
        title: '',
        body: '',
        data: { _cmht_recheck: true },
        sound: false,
        priority: 'low' as any,
      },
      trigger: {
        type: 'timeInterval' as any,
        seconds: NUDGE_EVAL_INTERVAL_SEC,
        repeats: false,
      },
    });
  } catch (error) {
    console.warn('[CMHT] Failed to schedule next check notification:', error);
  }
}

// ─── Background task definitions (skipped in Expo Go) ───
// TaskManager.defineTask calls native modules that don't exist in Expo Go.

if (!isExpoGo()) {
  // Trigger 1: Geofence transitions (most reliable on iOS)
  TaskManager.defineTask(GEOFENCE_TASK, async ({ data, error }) => {
    if (error) {
      console.error('[CMHT] Geofence task error:', error);
      return;
    }

    const { eventType, region } = data as {
      eventType: Location.GeofencingEventType;
      region: Location.LocationRegion;
    };

    if (!region) return;

    // Update current location state
    if (eventType === Location.GeofencingEventType.Enter) {
      setCurrentLocation(region.identifier as LocationId);
    } else if (eventType === Location.GeofencingEventType.Exit) {
      if (getCurrentLocation() === region.identifier) {
        setCurrentLocation('other');
      }
    }

    // Evaluate nudge on every geofence transition
    await runNudgeEvaluation('geofence');
  });

  // Trigger 2: Background location updates (~5 min wakeup)
  TaskManager.defineTask(LOCATION_UPDATE_TASK, async ({ error }) => {
    if (error) {
      console.error('[CMHT] Location update task error:', error);
      return;
    }

    await runNudgeEvaluation('location_update');
  });

  // Trigger 3: BackgroundFetch (low-priority fallback)
  TaskManager.defineTask(BACKGROUND_FETCH_TASK, async () => {
    await runNudgeEvaluation('background_fetch');
    return 2; // BackgroundFetchResult.NewData
  });
}

// ─── Start all background triggers ───

export async function startBackgroundTriggers(): Promise<void> {
  if (isExpoGo()) {
    console.log('[CMHT] Expo Go detected — skipping background task registration');
    return;
  }

  const hasPermission = await requestLocationPermissions();
  if (!hasPermission) {
    console.warn('[CMHT] Background location permission not granted');
    return;
  }

  // 1. Start geofencing (enter/exit campus zones)
  const { GEOFENCES } = await import('../constants/geofences');
  const regions = GEOFENCES.filter((g) => g.lat !== 0 && g.lng !== 0).map(
    (g) => ({
      identifier: g.id,
      latitude: g.lat,
      longitude: g.lng,
      radius: g.radius,
      notifyOnEnter: true,
      notifyOnExit: true,
    })
  );

  if (regions.length > 0) {
    await Location.startGeofencingAsync(GEOFENCE_TASK, regions);
  }

  // 2. Start background location updates (primary ~5 min wakeup on iOS)
  const isLocationUpdateRunning = await Location.hasStartedLocationUpdatesAsync(
    LOCATION_UPDATE_TASK
  ).catch(() => false);

  if (!isLocationUpdateRunning) {
    await Location.startLocationUpdatesAsync(LOCATION_UPDATE_TASK, {
      accuracy: Location.Accuracy.Balanced,
      // iOS: batch location updates and deliver every ~5 minutes
      deferredUpdatesInterval: 300_000, // 5 min in ms
      deferredUpdatesDistance: 0,       // deliver on time, not distance
      // Show the blue status bar indicator on iOS so user knows location is active
      showsBackgroundLocationIndicator: true,
      // Prevent iOS from pausing updates when device is stationary
      // (we WANT updates when stationary — that's our nudge trigger)
      pausesUpdatesAutomatically: false,
      // Activity type: "other" avoids iOS making assumptions about movement patterns
      activityType: Location.ActivityType.Other,
      // Android: use foreground service for reliable delivery
      foregroundService: {
        notificationTitle: 'CMHT Study Active',
        notificationBody: 'Monitoring context for micro-habit nudges',
        notificationColor: '#7F77DD',
      },
    });
  }

  // 3. BackgroundFetch fallback is registered automatically via defineTask above.
  // The actual iOS BGAppRefreshTaskRequest registration happens at build time
  // via expo-task-manager when BACKGROUND_FETCH_TASK is defined.

  // 4. Schedule the first "next check" notification
  await scheduleNextCheck();

  console.log('[CMHT] All background triggers started');
}

export async function stopBackgroundTriggers(): Promise<void> {
  if (isExpoGo()) return;

  try {
    const isGeofencing = await Location.hasStartedGeofencingAsync(GEOFENCE_TASK).catch(() => false);
    if (isGeofencing) {
      await Location.stopGeofencingAsync(GEOFENCE_TASK);
    }
  } catch {}

  try {
    const isLocationUpdate = await Location.hasStartedLocationUpdatesAsync(LOCATION_UPDATE_TASK).catch(() => false);
    if (isLocationUpdate) {
      await Location.stopLocationUpdatesAsync(LOCATION_UPDATE_TASK);
    }
  } catch {}

  try {
    const Notifications = await getNotifications();
    await Notifications.cancelScheduledNotificationAsync(NEXT_CHECK_NOTIFICATION_ID).catch(() => {});
  } catch {}
}

// ─── Permissions ───

async function requestLocationPermissions(): Promise<boolean> {
  const { status: fg } = await Location.requestForegroundPermissionsAsync();
  if (fg !== 'granted') return false;

  const { status: bg } = await Location.requestBackgroundPermissionsAsync();
  return bg === 'granted';
}

export async function requestNotificationPermissions(): Promise<boolean> {
  if (isExpoGo()) return false;
  const Notifications = await getNotifications();
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

// ─── Notification handler setup ───
// Also handles the silent "recheck" notifications by re-running evaluation.

export async function setupNotifications(): Promise<void> {
  if (isExpoGo()) return;
  const Notifications = await getNotifications();

  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data;

      // If this is our silent recheck notification, run evaluation
      if (data?._cmht_recheck) {
        await runNudgeEvaluation('scheduled_notification');
        // Don't show this notification to the user
        return {
          shouldShowAlert: false,
          shouldPlaySound: false,
          shouldSetBadge: false,
          shouldShowBanner: false,
          shouldShowList: false,
        };
      }

      // Normal nudge notification — show it
      return {
        shouldShowAlert: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      };
    },
  });
}
