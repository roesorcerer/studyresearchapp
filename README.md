# CMHT — Contextual Micro-Habit Teammate

A React Native research app that delivers context-aware micro-habit nudges during a 5-day, 10–15 participant study. The app reads on-device sensors (location, motion, calendar, app usage), ranks habits with time-series clustering, and applies hard-coded safety constraints before any nudge fires.

This is a research prototype, not a consumer product. It is built for a single university campus, a single 5-day study window, and a small participant pool. The "Production build" section at the bottom describes what would have to change to ship this beyond a thesis study.

[![Expo](https://img.shields.io/badge/Expo-50+-333333?style=flat-square&logo=expo)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-0.73+-blue?style=flat-square&logo=react)](https://reactnative.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5+-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org)

## Table of Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Project structure](#project-structure)
- [The AI layer](#the-ai-layer)
- [Sensor layer](#sensor-layer)
- [Sensor limitations during development](#sensor-limitations-during-development)
- [Outstanding work before participant deployment](#outstanding-work-before-participant-deployment)
- [Path to a production build](#path-to-a-production-build)
- [Testing](#testing)
- [Building](#building)
- [Troubleshooting](#troubleshooting)
- [Related documents](#related-documents)

## What it does

A participant runs the app for 5 days. The app watches sensor state in the background. When all 5 trigger conditions are true at once, it sends a nudge suggesting a single short habit (15 to 120 seconds). The participant can start the habit, swap to an alternative, or skip. Every event is logged. At the end of the study the log is exported as JSON for analysis.

**Trigger conditions (all must hold simultaneously):**

```
location != LECTURE_HALL
AND microphone == INACTIVE
AND (stationary >= 30 min OR work_app_open >= 60 min OR work_app_just_closed AND open_was >= 45 min)
AND next_event_minutes <= 60
AND last_nudge_minutes >= 20
```

**Five habits, all participant-selectable:**

| Habit | Duration |
|---|---|
| Box breathing | 60 sec |
| Neck stretch | 45 sec |
| Mindful sip | 15 sec |
| 2-min walk | 120 sec |
| Eye rest | 20 sec |

Participants pick 3 to 5 of these during onboarding. The selector only ever ranks habits from the participant's own pick list.

## Screenshots

| Screen | |
|---|---|
| Habit library (onboarding step 1) | ![Habit Selection](./assets/images/onboarding-habit-selection.png) |
| Habit library, selected | ![Habit Selection Confirmed](./assets/images/onboarding-habit-selection-confirmed.png) |
| Weekly schedule (onboarding step 2) | ![Weekly Schedule Setup](./assets/images/onboarding-schedule.png) |
| Add event modal | ![Add Event Modal](./assets/images/onboarding-add-event.png) |
| Home dashboard | ![Home Screen](./assets/images/home.png) |
| Nudge card | ![Nudge Notification](./assets/images/nudge.png) |
| History (calendar view) | ![Nudge History](./assets/images/history.png) |

The home screen carries most of the day-to-day surface. It shows live sensor state, today's schedule with active/upcoming/passed status, a manual work session log, a real `react-native-maps` view with the participant's GPS dot and the three campus geofences, and the nudge eligibility banner.

## Tech stack

| Layer | Choice |
|---|---|
| App framework | React Native via Expo (managed workflow with prebuild) |
| Routing | Expo Router (file-based, `app/` directory) |
| Language | TypeScript |
| Storage | AsyncStorage |
| Maps | `react-native-maps` (Apple Maps on iOS, Google Maps on Android via `PROVIDER_GOOGLE`) |
| Sensors | `expo-location`, `expo-sensors`, `expo-application` |
| Background | `expo-task-manager`, `expo-notifications` |

No backend. Everything is local. The export is a JSON dump from a button on the history screen.

## Quick start

Requires Node 18+ and Android Studio. Android is the primary build target. iOS support is on the roadmap but not the current priority.

```bash
git clone <repo>
cd cmht
npm install

# Android (primary)
npx expo run:android

# iOS (when porting)
cd ios && pod install && cd ..
npx expo run:ios
```

`npx expo start` works for everything except the campus map. The map needs a dev build because `react-native-maps` is not available in Expo Go. The home screen handles this with a fallback card that says "Map requires a development build".

## Project structure

```
cmht/
├── app/                                 # Screens (Expo Router file-based)
│   ├── _layout.tsx                      # Root navigation stack
│   ├── index.tsx                        # Splash, routes to onboarding or home
│   ├── home.tsx                         # Home dashboard (the main surface)
│   ├── nudge.tsx                        # Nudge card with primary + 2 alternatives
│   ├── activity.tsx                     # Habit timer with phase progress
│   ├── history.tsx                      # Monthly calendar with per-day event dots
│   └── onboarding/
│       ├── _layout.tsx                  # Registers habit-library + schedule only
│       ├── habit-library.tsx            # Step 1 of 2
│       └── schedule.tsx                 # Step 2 of 2 (24h vertical calendar)
├── src/
│   ├── ai/
│   │   ├── timeSeriesClusterSelector.ts # Hourly series + k-means + context shrinkage
│   │   ├── clusteringConfig.ts          # Tunable hyperparameters
│   │   ├── nudgeEngine.ts               # Trigger rule + "Why now?" text
│   │   ├── habitSelector.ts             # Calls the ranker, returns primary + alternatives
│   │   ├── constraints.ts               # 5 hard-coded safety rules + cooldown
│   │   └── suppressionManager.ts        # 3-strike learned suppression
│   ├── sensors/
│   │   ├── locationSensor.ts            # Geofence getter/setter
│   │   ├── motionSensor.ts              # Accelerometer stationary timer
│   │   ├── appUsageSensor.ts            # AppState listener + manual override
│   │   └── calendarSensor.ts            # Reads onboarding schedule
│   ├── storage/
│   │   ├── logStore.ts                  # Nudge event append/read/export
│   │   └── settingsStore.ts             # Habits, events, flags
│   ├── tasks/
│   │   └── backgroundNudge.ts           # 4-layer wakeup (geofence, location, fetch, notification)
│   └── constants/
│       ├── theme.ts                     # Design tokens
│       ├── habits.ts                    # 5 habits with phases
│       └── geofences.ts                 # UMD campus coordinates
├── scripts/
│   └── evaluate-rankers.js              # Compare legacy bandit vs clustering on logs
├── assets/images/                       # Screenshots
├── app.json                             # Expo config + permission strings
└── eas.json                             # Build config

# Orphaned (file may still exist, not in the nav stack):
# app/onboarding/surveys.tsx             # PSS + Barriers handoff, needs rewiring
```

## The AI layer

The selector ranks the participant's selected habits by combining a 24-hour adherence pattern with the current location and event-stress context. It backs off to stable priors when there is not enough data to personalize, which matters because a 5-day study does not produce much data per `{habit, location, stress}` cell.

**Pipeline (`timeSeriesClusterSelector.ts`):**

1. Build a 24-bin hourly success series per habit. Outcomes are weighted (completed = 1, stopped early = 0.5, skipped = 0) with a recency half-life decay.
2. Smooth each series with a 3-tap circular kernel so clustering reads shape, not single-hour spikes.
3. Cluster habits with k-means (default k = 2, 6 iterations).
4. Compute a temporal score by blending the habit's own current-hour rate with its cluster centroid's current-hour rate. Sparse data leans on the cluster, dense data leans on the individual.
5. Compute a context score from recency-weighted outcomes restricted to the current location and event stress. Shrink that into the temporal score the same way.
6. Cold-start guard: if total events are below `minEventsForPersonalization`, return 0.5 for everything and let the tie-break (shortest duration) pick the lowest-friction habit.

**Why clustering, not a bandit.** The earlier prototype used a multi-armed bandit keyed on `{habit, location, stress}`. With 5 habits, 4 location bins, and 4 stress bins, that is 80 arms. A 5-day study generates nowhere near enough samples to let those arms converge. Clustering pools information across habits with similar daily patterns, which is cheaper in data and easier to defend in a methods section.

**Tunable config (`clusteringConfig.ts`):**

```ts
{
  lookbackDays: 5,
  recencyHalfLifeDays: 2,
  minEventsForPersonalization: 6,
  maxClusterCount: 2,
  hourlySupportTarget: 3,
  contextSupportTarget: 2,
}
```

Change those without touching selector logic.

**Hard-coded safety constraints (`constraints.ts`).** Cannot be overridden:

1. `doNotDisturb` flag is true.
2. Time is between 22:00 and 07:00.
3. Location is `lecture_hall` and a class is scheduled (±5 min buffer).
4. Microphone is active.
5. Last nudge less than the cooldown ago (20 min, or 40 min if the previous dismissal was while the device was moving).

**Learned suppression (`suppressionManager.ts`).** State persists in AsyncStorage under `@cmht_suppression` and resets at midnight:

- Three consecutive dismissals of the same `{habit, location}` pair suppresses that habit at that location for the rest of the day.
- A dismissal while moving extends cooldown to 40 min.
- A completion resets the 3-strike counter for that pair.

## Sensor layer

Four sensors feed the trigger rule. Each one degrades gracefully if it is unavailable.

| Sensor | What it provides | Failure mode |
|---|---|---|
| Location | `library`, `cafe`, `lecture_hall`, or `other` | Returns `other`. Lecture hall safety constraint cannot fire. |
| Motion | `stationary_minutes` | Returns 0. Long-sit trigger cannot fire. |
| App usage | Active app id and open duration | Returns `none`. Deep-work and task-completion triggers cannot fire. |
| Calendar | Next event name, minutes until, stress, location tag | Returns null. Event-approaching trigger cannot fire. |

The nudge can still fire from any one trigger working, so the system is robust to one or two sensors failing. It collapses only if all activity triggers are unavailable at once.

## Sensor limitations during development

Android is the primary build target. These are the limits that have actually shaped the build, in order of how much they cost in dev time. iOS-specific notes are at the end for whenever the port happens.

### Doze mode and battery optimization

Android's Doze mode (6.0+) suspends background work when the device is idle and unplugged. App Standby (6.0+) deprioritizes apps the user has not opened in days. On top of that, every major OEM ships their own aggressive battery saver: Samsung (One UI), Xiaomi (MIUI), OnePlus (OxygenOS), Huawei (EMUI), and Oppo (ColorOS) all kill backgrounded apps more aggressively than stock Android does.

What this means for the trigger rule. A nudge that should fire at 14:00 might not fire until the participant unlocks the phone at 14:23, or might not fire at all if the OEM has killed the foreground service. The 5-day study window is short enough that even a few missed nudges per participant is a real signal-quality problem.

**What is built.** `expo-location` is configured with `isAndroidForegroundServiceEnabled: true`, which spins up a persistent foreground service for location updates. This is the most reliable background execution primitive Android offers. It survives Doze mode for location updates specifically, and the persistent notification cannot be hidden by the user (Android requirement, not a choice). Geofence enter/exit events are delivered via Google Play Services and remain reliable even when the foreground service is throttled.

**What still needs testing.** Battery optimization whitelisting on at least one Samsung device (largest market share by far in the US Android base) and one non-Samsung manufacturer. Confirm the foreground service notification stays visible and the app stays alive across a 30-minute screen-off period. The emulator does not simulate Doze. Test on a real device with `adb shell dumpsys deviceidle force-idle` to force Doze, then observe whether geofence transitions still trigger.

### Background location permission flow (Android 10+)

Foreground location (`ACCESS_FINE_LOCATION`) is a normal runtime permission. Background location (`ACCESS_BACKGROUND_LOCATION`) is separate and requires a second prompt. On Android 11+ the prompt does not even appear in-app. The user gets sent to the OS Settings page and has to manually pick "Allow all the time".

This is a participant-onboarding problem more than a code problem. The IRB consent form needs to walk through what the participant will see, why they need to pick "Allow all the time" instead of "Only while using the app", and what to do if they accidentally pick the wrong option (revoke and re-prompt from app settings).

The visible "Background location is being used" notification on Android is the equivalent of the iOS blue pill. It will be visible to the participant the entire study. This is a hard OS requirement, not a config choice.

### Geofencing

Geofences are delivered through Google Play Services on Android. This is generally reliable as long as the device has Play Services installed, which all consumer phones do but some emulator images do not. Confirm the AVD is the "Google Play" variant, not the bare AOSP image.

Indoor GPS still drifts 30 to 50 meters on Android too. Geofence radii are set to 50 to 70 m to compensate. This works on the UMD campus where the three buildings are far enough apart that radii do not overlap.

Mid-range and budget Android chipsets have noisier GPS than flagship devices. If the cohort includes a wide range of phones, expect more noise on the location field for participants with budget devices.

### App usage detection

iOS blocks third-party access to the foreground bundle ID entirely. Android does not, but the API path is awkward.

Android exposes foreground app information via `UsageStatsManager`, which requires `PACKAGE_USAGE_STATS`. This is a "special permission" that cannot be granted at runtime. The user must manually enable it in Settings → Apps → Special access → Usage data access. There is no in-app prompt for it, only a deep-link to the right Settings page. This is a participant-compliance problem (some will refuse, some will forget).

`expo-application` and React Native's `AppState` only track the host app's own foreground/background state, not other apps.

**What is built.** A manual workaround: the home screen "Log work session" card with PDF / IDE / Writing buttons that call `setCurrentApp(bundleId)` directly. This works on both platforms, sidesteps the permission issue, and gives clean start/end timestamps. Cost: data quality on `app_open_min` is bounded by participant compliance, not by the API.

A future production build could implement true `UsageStatsManager` integration on Android as a bonus signal layered on top of the manual log. Out of scope for the 5-day study.

### Microphone status

Both platforms restrict the ability to detect whether the system mic is in use by another app. The constraint reliably catches mic capture initiated from inside the host app. It does not catch a Zoom call running in another app on the same device.

Android exposes `AudioManager.getMode()` which returns hints (in-call, ringtone, etc.) but does not reliably tell you "another app is recording right now". Calling `MediaRecorder.start()` to test for mic availability is invasive and would itself trigger the privacy indicator.

For the study, the assumption is that participants are honest about not nudging during calls. The constraint is a defense against the app's own mic usage, not against external apps.

### Phone-on-person assumption

The accelerometer and location sensors track the phone, not the participant. If the participant leaves the phone on a desk and walks out, the app still thinks they are stationary at that location. There is no software fix on either platform. Set the expectation in onboarding and ask about it in the exit interview.

### Calendar source

There is no Google Calendar or OS Calendar integration on either platform. The participant enters their schedule manually during onboarding and edits it from the home screen. This was a deliberate trade. Adding OAuth and provider sync was out of scope for a 5-day study.

If you do add Google Calendar later, on Android that means using the Calendar Provider Content Resolver and requesting `READ_CALENDAR`. Google Calendar app data should be available since most Android users sign in with a Google account. Other calendar providers (Samsung Calendar, Outlook) are a separate integration each.

### Self-reported stress

Stress level on each calendar event is self-reported (low / med / high). It is not validated against any objective load measure. This is consistent with PSS, which also measures perceived stress, but it should be called out clearly in methods.

### Low-data regime for clustering

Five days is short for hourly pattern learning. The cold-start guard (`minEventsForPersonalization: 6`) and the support-weighted shrinkage to cluster centroids are the main defenses. Early nudges will be effectively prior-driven and will default to shortest-duration habits via the tie-breaker. Report per-participant event counts alongside adherence rates.

### iOS porting notes

When the iOS port happens, expect these to be the largest deltas from the Android build. None are blockers, but they are real engineering work.

- **Background execution is much harder.** iOS's `BackgroundFetch` runs every 15 to 60 minutes at iOS's discretion, not at all under low battery. The fix is the four-layer wakeup hierarchy already stubbed in `src/tasks/backgroundNudge.ts`: geofence enter/exit (guaranteed), `startLocationUpdatesAsync` with `deferredUpdatesInterval: 300000ms` (reliable, ~5 min), `BackgroundFetch` (fallback only), pre-scheduled silent notification 300 s after each evaluation. Required iOS config: `pausesUpdatesAutomatically: false` so iOS does not suspend location updates when stationary, which is exactly when nudges are needed. `showsBackgroundLocationIndicator: true` so the blue pill stays visible. Even with all of this, iOS can still throttle under aggressive battery saver. Document as a methods limitation.
- **App usage detection is impossible** on iOS. The manual work-session log is the only path. Same code already runs on iOS, so this is free.
- **Apple Maps replaces Google Maps.** `react-native-maps` already handles this via the `provider` prop. No code change, but visual QA needed because Apple's tile rendering is different.
- **Permission strings** in `Info.plist` need to match what is currently in `app.json` for Android. Particularly `NSLocationAlwaysAndWhenInUseUsageDescription` for background location, which Apple reviews carefully.

## Outstanding work before participant deployment

Worked from the project doc. Grouped by severity.

### 🔴 Blockers

- **Rewire PSS Baseline + Barriers surveys.** The Surveys screen was removed from the onboarding stack during a refactor. Neither the Day 0 baseline nor the Day 5 post-study handoff is reachable. Pre/post PSS comparison is the primary outcome measure, so this blocks the study. Two options: re-register `surveys.tsx` as step 2 of 3 in onboarding (push schedule to step 3), or move both handoffs to standalone Day 0 / Day 5 banners on Home. The orphaned AsyncStorage keys (`study_start_date`, `study_end_date`, `pss_baseline_complete`, `barriers_complete`) need re-introducing wherever this lands.
- **Build the three Qualtrics surveys** (PSS-10 baseline, Barriers, PSS-10 post-study) and replace placeholder URLs.
- **Wire the real research server endpoint** in `logStore.ts`. Currently `exportLogAsJSON` only logs to console and shows an Alert.
- **Capture participant ID** during setup and include it in every log entry.
- **IRB consent form language** must cover always-on location permission, the visible blue indicator pill, and that GPS coordinates are not stored (only the resolved zone name).

### 🟡 Important before Day 1

- Walk in and out of each campus geofence on a real device to validate the entered UMD coordinates against indoor GPS drift.
- Full end-to-end test on Android: onboarding → receive nudge → complete activity → check history.
- Background test: leave the app backgrounded for 30+ minutes on a real device and confirm a nudge fires. Emulator does not exercise the same throttling paths.
- Doze mode test: `adb shell dumpsys deviceidle force-idle`, then check that geofence transitions still trigger and the foreground service notification is still visible.
- OEM compatibility check: test on a Samsung device (One UI is the largest US Android segment) and at least one non-Samsung manufacturer. Battery optimization must be whitelisted on each.
- Update the IRB consent form language to walk participants through the Android 11+ background location flow (the OS sends them to Settings, in-app prompt does not appear).
- IRB consent must also cover the persistent foreground service notification ("Background location is being used"), which cannot be hidden.
- Clustering sanity check: seed a test device with ~20 synthetic log entries across two distinct hourly patterns and confirm the selector splits them into two clusters.

### 🟢 Polish

- Fix stale onboarding step indicators. `habit-library.tsx` shows "1 of 3" with a 33% progress bar (should be "1 of 2", 50%). `schedule.tsx` shows "2 of 2" but only fills the bar to 66% (should be 100%). Both date back to when Surveys was step 3.
- Remove emoji icons from nudge card context chips.
- Activity screen: full-width teal Done button.
- Day-detail JSON preview on the history screen: show all 11 schema fields, not just the top-level ones.
- Take fresh screenshots of the updated home screen (today's schedule, work session log, live map).

## Path to a production build

The current build is scoped to a thesis study. Going beyond that requires real work in five areas. None of this is a refactor of the AI layer. The selector and constraints are the right shape for a longer deployment too.

### Backend

There is none right now. A production build needs:

- An authenticated API for log upload (JWT or similar).
- A user account model with stable participant IDs across reinstalls.
- Server-side nudge log storage with at-rest encryption.
- A way to push hyperparameter changes (`clusteringConfig`) and the geofence list without an app release.
- Crash reporting (Sentry, Bugsnag) and basic event analytics.

### Multi-campus geofences

Geofence coordinates are hardcoded to UMD in `src/constants/geofences.ts`. A production build needs:

- A geofence registration flow during onboarding so each user can add their own "study spot", "lecture hall", and "café" zones.
- A way to manage > 3 zones without bloating the home screen map.
- Server-stored geofence definitions per user.

### Privacy and compliance

- Privacy policy covering location, calendar, app usage, and microphone access.
- GDPR / CCPA data subject request handling (export, deletion).
- Defined data retention policy. Currently logs persist on device forever.
- Consent re-prompt flow if permissions are revoked mid-study.

### Configuration for longer time horizons

Defaults are tuned for 5 days. A production build with longer engagement should:

- Lift `lookbackDays` from 5 to something like 30.
- Reduce `recencyHalfLifeDays` aggressiveness (currently 2 days, which is right for a 5-day study, too aggressive for a 30-day one).
- Raise `minEventsForPersonalization` from 6 toward 30 or so to reduce false personalization.
- Allow `maxClusterCount` > 2 once participants have more than 5 candidate habits.
- Probably move from k-means to a soft-cluster method (GMM or fuzzy c-means) once the candidate pool grows.

### Habit library

Currently 5 hardcoded habits with hardcoded phase configs. A production build needs:

- A user-editable habit list with custom durations, phases, and instructions.
- An optional "library" of curated habits the user can add from.
- A way for researchers to push new habits without an app release.

### Notifications

Local notifications via `expo-notifications` are fine for a 5-day study. A production build needs:

- A real push notification service (FCM for Android, APNs for the iOS port) for reliability.
- Notification grouping and rate limiting at the OS level, not just in app logic.
- A clear "snooze for 1 hour" affordance distinct from "skip".

## Testing

### Manual nudge

The home screen has a "Test nudge" button that bypasses the trigger rule and goes straight to the nudge card. Use this to verify the selector and the activity timer without waiting for sensors to align.

### Suppression rules

| Rule | How to test |
|---|---|
| Lecture hall + active class | Add a class event in onboarding, walk into the lecture hall geofence during the event window. |
| Microphone | Start a recording or call inside the app, trigger Test nudge. |
| Quiet hours | Change the system clock to 23:00, trigger Test nudge. |
| Cooldown | Trigger two test nudges within 20 min. |
| 3-strike suppression | Skip the same habit 3 times at the same location. |

### Sensors on emulator

- **Android Emulator location:** Extended Controls → Location. Make sure the AVD is the Google Play variant or geofencing will not fire.
- **Doze mode:** Cannot be simulated in the emulator. Test on a real device with `adb shell dumpsys deviceidle force-idle` to force Doze, then check whether geofence transitions still fire.
- **Battery optimization whitelisting:** Settings → Battery → Battery optimization → CMHT → Don't optimize. Test that the foreground service notification stays visible across a 30-minute screen-off period.
- **Motion (accelerometer):** Not exposed in the Android emulator. Test on a physical device.
- **App usage:** Use the manual "Log work session" buttons on the home screen. Automatic detection via `UsageStatsManager` is not implemented (see the App usage detection limitation above).
- **iOS Simulator location** (when porting): Features → Location → Custom Location.

### Offline ranker comparison

```bash
npm run evaluate:rankers -- ./path/to/nudge-log.json
```

This runs both the legacy bandit and the current clustering selector against an exported log and reports top-1 agreement rates. Use this when tuning `clusteringConfig.ts`.

### Data export

History screen → "Export JSON" button. Confirm:

- All 11 fields per event are present (`nudge_id`, `timestamp`, `day`, `location`, `stationary_min`, `app_id`, `app_open_min`, `next_event_min`, `event_stress`, `habit_suggested`, `outcome`, `duration_sec`).
- Timestamps are ISO 8601.
- No GPS coordinates leak into the payload (only resolved zone names).

## Building

EAS is configured in `eas.json`.

```bash
# Android dev build
eas build -p android --profile development

# iOS dev build
eas build -p ios --profile development

# Production builds
eas build -p android --profile production
eas build -p ios --profile production
```

See the [EAS Build docs](https://docs.expo.dev/build/introduction/) for store submission.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Map shows "Map requires a development build" | You are running in Expo Go. Run `npx expo run:ios` or `npx expo run:android` for a dev build. |
| No nudges fire even when conditions look right | Check that `last_nudge_minutes >= 20` (or 40 if extended cooldown is on). Reset by clearing AsyncStorage. |
| `react-native-maps` build fails on Android | Confirm `PROVIDER_GOOGLE` is configured in `app.json` with a real Google Maps API key. |
| Stationary timer never increments | On Android, confirm the foreground service is running (notification visible) and battery optimization is disabled for the app. On iOS the accelerometer is not available in background, so test on a real device with the app in foreground. |
| Geofence transitions never fire on Android | AVD must be the Google Play variant. Real devices must have Google Play Services. Confirm location permission is set to "Allow all the time", not "Only while using the app". |
| Foreground service notification disappears | The OEM has killed the app. Whitelist in battery optimization settings. Test against the participant's own device manufacturer before Day 1. |
| Selector keeps suggesting Mindful sip | This is correct cold-start behavior. The 15-second habit wins the duration tie-break until 6 events accumulate. |
| TypeScript errors after pulling | `npx tsc --noEmit` to surface them, then `rm -rf node_modules && npm install`. |
| Port 8081 in use | `lsof -ti:8081 \| xargs kill -9`. |

## Related documents

- `CMHT.md` — Full project doc with screen-by-screen status, goal alignment tracker, session log, and known limitations. The authoritative source for the current state of the build.
- `src/ai/clusteringConfig.ts` — All tunable hyperparameters in one file.
- `src/constants/geofences.ts` — Campus coordinates and the work app bundle list.
- `src/types/` — Shared TypeScript types for `NudgeEvent`, `SensorContext`, `CalendarEvent`, `HabitId`, `LocationId`, `StressLevel`, `SuppressionState`.

---

_Research prototype. Not for general consumer use. UMD HCI thesis project._