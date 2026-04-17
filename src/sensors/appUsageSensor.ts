import { AppState, AppStateStatus } from 'react-native';
import { AppId } from '../types';
import { WORK_APPS } from '../constants/geofences';

let currentAppId: AppId = 'none';
let appOpenMinutes = 0;
let workAppJustClosed = false;
let workAppSessionMinutes = 0;
let intervalId: ReturnType<typeof setInterval> | null = null;
let appStateSubscription: ReturnType<typeof AppState.addEventListener> | null = null;

export function getCurrentAppId(): AppId {
  return currentAppId;
}

export function getAppOpenMinutes(): number {
  return appOpenMinutes;
}

export function getWorkAppJustClosed(): boolean {
  return workAppJustClosed;
}

export function getWorkAppSessionMinutes(): number {
  return workAppSessionMinutes;
}

// In MVP, since React Native can't detect other foreground apps on iOS/Android
// without special system permissions, we simulate this with manual tracking.
// For the research build, the researcher can set this via a debug panel.
export function setCurrentApp(appBundleId: string): void {
  workAppJustClosed = false;

  if (WORK_APPS.includes(appBundleId)) {
    const prevId = currentAppId;
    if (appBundleId.includes('adobe') || appBundleId.includes('goodreader')) {
      currentAppId = 'pdf_reader';
    } else if (
      appBundleId.includes('jetbrains') ||
      appBundleId.includes('VSCode')
    ) {
      currentAppId = 'ide';
    } else {
      currentAppId = 'word_processor';
    }

    if (prevId === 'none') {
      appOpenMinutes = 0;
    }
  } else {
    // Non-work app or no app
    if (currentAppId !== 'none') {
      workAppJustClosed = true;
      workAppSessionMinutes = appOpenMinutes;
    }
    currentAppId = 'none';
    appOpenMinutes = 0;
  }
}

export function clearWorkAppClosed(): void {
  workAppJustClosed = false;
  workAppSessionMinutes = 0;
}

export function startAppUsageTracking(): void {
  // Track app open duration
  intervalId = setInterval(() => {
    if (currentAppId !== 'none') {
      appOpenMinutes += 1;
    }
    // Auto-clear workAppJustClosed after 5 minutes
    if (workAppJustClosed && workAppSessionMinutes > 0) {
      workAppSessionMinutes -= 1;
      if (workAppSessionMinutes <= 0) {
        workAppJustClosed = false;
      }
    }
  }, 60000);

  // Listen for app state changes
  appStateSubscription = AppState.addEventListener(
    'change',
    (state: AppStateStatus) => {
      if (state === 'background' || state === 'inactive') {
        // App went to background - could be closing a work app
        if (currentAppId !== 'none') {
          workAppJustClosed = true;
          workAppSessionMinutes = appOpenMinutes;
        }
      }
    }
  );
}

export function stopAppUsageTracking(): void {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  appStateSubscription?.remove();
  appStateSubscription = null;
}
