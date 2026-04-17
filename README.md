# CMHT App - Community Mental Health Tracker

A cross-platform mobile application built with React Native and Expo that helps users track habits, receive intelligent nudges, and build positive behavioral patterns. The app uses AI-powered algorithms to optimize habit tracking and provide personalized recommendations.

[![Expo](https://img.shields.io/badge/Expo-50+-333333?style=flat-square&logo=expo)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-0.73+-blue?style=flat-square&logo=react)](https://reactnative.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5+-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org)
[![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)

## Table of Contents

- [Features](#features)
- [Known Limitations](#known-limitations)
- [AI Engine Explanation](#ai-engine-explanation)
- [Sensor Integration](#sensor-integration)
- [Screenshots](#screenshots)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Development](#development)
- [Testing Features](#testing-features)
- [Deployment Considerations](#deployment-considerations)
- [Building for Production](#building-for-production)
- [Troubleshooting](#troubleshooting)

## Features

- **Habit Tracking**: Log and monitor daily habits with ease
- **AI-Powered Nudges**: Intelligent reminders and suggestions based on user behavior and patterns
- **Smart Scheduling**: Calendar integration with motion and location sensors for contextual nudges
- **Habit Library**: Curated collection of habits to get started quickly
- **App Usage Monitoring**: Track app usage patterns to provide relevant suggestions
- **Geofence-Based Notifications**: Location-aware habit reminders
- **Onboarding Flow**: Intuitive setup experience for new users
- **Activity & History**: View habit completion history and activity logs
- **Persistent Storage**: Local data storage with secure settings management

## Known Limitations

### Sensor Limitations

The app relies on device sensors for contextual nudging, but sensor functionality varies significantly across platforms and devices:

#### Location Sensor
- **iOS Limitation**: Background location tracking requires "Always" permission, which Apple restricts heavily since iOS 13. Location updates may be delayed or throttled.
- **Android Limitation**: Background location access is restricted on Android 8+. Precise geofencing requires foreground service or may fail silently.
- **Testing Impact**: Simulated location in emulators works for basic testing, but real geofence accuracy cannot be fully tested.
- **Workaround**: The app falls back to user-provided schedule information when real-time location is unavailable.

#### Motion Sensor (Accelerometer)
- **iOS Limitation**: Motion data only available when the app is in foreground. Background motion detection is not available.
- **Android Limitation**: Some budget devices have inaccurate accelerometers; sensitivity varies by manufacturer.
- **Testing Impact**: Cannot test stationary time detection in background on iOS.
- **Workaround**: Motion detection helps suppress nudges but is not a critical feature—nudges still fire based on schedule/calendar.

#### Microphone Status
- **iOS/Android**: Cannot reliably detect if microphone is in use by the system or other apps. Detection works only for app-initiated access.
- **Testing Impact**: Microphone suppression rules may not trigger as expected in real classrooms with student audio.
- **Workaround**: Users can manually skip nudges; suppression is an enhancement, not a requirement.

#### App Usage Monitoring
- **iOS**: Limited app usage detection. iOS privacy restrictions prevent detailed app switching data.
- **Android**: Requires `PACKAGE_USAGE_STATS` permission; not available on some Android versions.
- **Testing Impact**: App usage contextual nudging works best on Android; iOS primarily relies on calendar events.

#### Calendar Integration
- **iOS**: Works reliably with iOS Calendar and iCloud calendars.
- **Android**: Requires calendar provider integration; only detects events from default Calendar app.
- **Testing Impact**: Third-party calendar apps (Google Calendar, Outlook) may not sync on emulator.

### Application Impact

When sensors are unavailable:
1. **Nudges still function** based on scheduled times and calendar events
2. **Contextual intelligence is reduced**—nudges may be less timely
3. **Suppression rules have limited effect**—some constraints won't apply
4. **User experience degrades gracefully**—app remains functional with fallback logic

## AI Engine Explanation

### How the Nudge Engine Works

The app uses **time-series clustering** combined with **constraint-based filtering** to optimize nudge delivery:

#### Core Components

**1. Habit Selector (`src/ai/habitSelector.ts`)**
- Filters selected habits by suppression rules
- Requests a clustered ranking from the time-series selector
- Returns one primary habit and fallback alternatives

**2. Time-Series Clustering (`src/ai/timeSeriesClusterSelector.ts`)**
- Builds a 24-hour adherence time series for each habit from recent nudge outcomes
- Applies recency weighting so recent behavior influences ranking more than old data
- Clusters habit series with k-means to identify behaviorally similar habits
- Scores each habit from three signals:
  - current-hour habit performance
  - current-hour cluster performance
  - context match for location and event stress

**3. Nudge Engine (`src/ai/nudgeEngine.ts`)**
- Decides when to send nudges
- Evaluates user's current context (time, location, app usage)
- Applies constraints and suppression rules
- Returns nudge payload with habit recommendation

**4. Suppression Manager (`src/ai/suppressionManager.ts`)**
- Implements suppression rules to avoid intrusive nudges
- Checks microphone status, calendar conflicts, location constraints
- Prevents nudges during:
  - Lectures or classes (detected via calendar + microphone)
  - High-stress activities
  - Personal time (after-hours, weekends)

#### Data Flow

```
User Interaction → Sensors Collect Data → AI Engine Evaluates Context
                                              ↓
                                    Does it pass constraints?
                                         ↙           ↘
                                       No            Yes
                                        ↓             ↓
                                   Don't Send    Select Best Habit
                                             (Time-Series Clustering)
                                                      ↓
                                                Send Nudge
                                                      ↓
                                            Track User Response
                                                      ↓
                                        Update Algorithm State
```

### Data Requirements

#### Minimum Data for AI to Function

The AI requires the following data points:

**Per Habit:**
- Habit name and description
- Duration (in seconds)
- Creation timestamp
- Completion count
- Skip count
- Last triggered time

**Per Nudge:**
- Nudge ID
- Habit ID sent
- Timestamp sent
- User response (completed, skipped, ignored)
- Context data (time, location, app usage)

**Per User Session:**
- Selected habits (3-5 minimum for good recommendations)
- Calendar events (at least 1 recurring event)
- Stress level indicators
- Location preferences (geofences)

#### Sensor Data Collected (Optional but Improves Results)

- **Location**: GPS coordinates, current zone (inside/outside geofence)
- **Motion**: Accelerometer data for stationary time detection
- **Calendar**: Event name, start/end time, stress level, location
- **Microphone**: Is microphone active? (Boolean)
- **App Usage**: Current app in foreground (Android only)

#### Storage & Privacy

- **All data stored locally** on device (SQLite)
- **No server communication**—fully offline
- **No tracking** of personal habits beyond app usage
- **Data persisted** across app sessions
- **Export available** via JSON export feature

## Sensor Integration

### Sensor Architecture

```
Device Sensors
    ↓
Sensor Handlers (src/sensors/)
    ├── locationSensor.ts
    ├── motionSensor.ts
    ├── appUsageSensor.ts
    ├── calendarSensor.ts
    └── microphoneSensor.ts
    ↓
Background Tasks (src/tasks/)
    └── backgroundNudge.ts
    ↓
AI Engine & Suppression
    ↓
Nudge Display
```

### Permissions Required

**iOS (Info.plist):**
- `NSLocationWhenInUseUsageDescription`: For location access
- `NSLocationAlwaysAndWhenInUseUsageDescription`: For background location
- `NSCalendarsUsageDescription`: For calendar events
- `NSMotionUsageDescription`: For motion/accelerometer data
- `NSMicrophoneUsageDescription`: For microphone access

**Android (AndroidManifest.xml):**
- `android.permission.ACCESS_FINE_LOCATION`: Precise GPS
- `android.permission.ACCESS_COARSE_LOCATION`: Approximate location
- `android.permission.READ_CALENDAR`: Calendar events
- `android.permission.BODY_SENSORS`: Motion sensors
- `android.permission.RECORD_AUDIO`: Microphone status
- `android.permission.PACKAGE_USAGE_STATS`: App usage (Android 5.1+)

### Permission Flow

Permissions are requested during onboarding:
1. User completes habit selection
2. App requests all necessary permissions
3. Users can deny permissions; app remains functional with fallback logic
4. Suppression rules have reduced effectiveness without sensor data

## Screenshots

```
Onboarding (Habit Selection) → Onboarding (Schedule) → Home → Nudge → Activity & History
```

### Key Features in Action

| Feature | Screenshot |
|---------|-----------|
| **Onboarding - Habit Library** | ![Habit Selection](./assets/images/onboarding-habit-selection.png) |
| **Onboarding - Select Habits** | ![Habit Selection Confirmed](./assets/images/onboarding-habit-selection-confirmed.png) |
| **Onboarding - Weekly Schedule** | ![Weekly Schedule Setup](./assets/images/onboarding-schedule.png) |
| **Add Calendar Event** | ![Add Event Modal](./assets/images/onboarding-add-event.png) |
| **Home Screen** | ![Home Screen with Today's Activities](./assets/images/home.png) |
| **Nudge Display** | ![Nudge Notification](./assets/images/nudge.png) |
| **Activity History** | ![Nudge History & Calendar](./assets/images/history.png) |

### Screenshot Details

- **Onboarding Flow**: Guides users through selecting 3-5 habits from a curated library, then setting up their weekly schedule with calendar integration
- **Smart Scheduling**: Links habits to calendar events with stress level indicators and location awareness
- **AI-Powered Nudges**: Contextual reminders based on sensor data (location, motion, app usage, calendar events)
- **Activity Tracking**: View all nudges sent, completed, and skipped with date filtering
- **Sensor Dashboard**: Real-time monitoring of location, accelerometer, app usage, and microphone status

## Tech Stack

### Frontend
- **React Native**: Cross-platform mobile development
- **Expo**: Development platform and managed services
- **Expo Router**: File-based routing (similar to Next.js)
- **TypeScript**: Static type checking
- **ESLint**: Code quality and linting

### Backend Integration
- **Local Storage**: SQLite via Expo
- **Sensors**: Motion, Calendar, Location, App Usage
- **Background Tasks**: Background notifications and nudges

### Key Libraries
- **Expo Router**: Navigation and routing
- **React Hooks**: State management

## Prerequisites

- **Node.js**: v18.0.0 or higher
- **npm** or **yarn**: Package manager
- **iOS**: Xcode 15+ (for iOS development)
- **Android**: Android Studio and SDK (for Android development)
- **EAS CLI**: For building and submitting (optional for local development)

```bash
# Install Node.js from: https://nodejs.org/
# Install EAS CLI globally
npm install -g eas-cli
```

## Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd cmht
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Install pods (iOS only)**
   ```bash
   cd ios
   pod install
   cd ..
   ```

4. **Setup environment variables**
   ```bash
   cp .env.example .env.local
   # Edit .env.local with your configuration
   ```

## Getting Started

### Development Mode

1. **Start the development server**
   ```bash
   npx expo start
   ```

2. **Open in your preferred environment**
   - Press `i` for iOS Simulator
   - Press `a` for Android Emulator
   - Press `w` for web browser
   - Scan QR code with Expo Go app on physical device

### Debugging

- **React DevTools**: Available in Expo development menu
- **Network Inspector**: Accessible via Expo CLI
- **Console Logs**: Visible in terminal

### Hot Reload

Changes to files are automatically reflected in the running app without restarting.

## Project Structure

```
cmht/
├── app/                           # Main application code
│   ├── _layout.tsx               # Root layout and navigation
│   ├── index.tsx                 # Home screen
│   ├── activity.tsx              # Activity tracking screen
│   ├── history.tsx               # History view screen
│   ├── nudge.tsx                 # Nudge display screen
│   ├── home.tsx                  # Home screen
│   └── onboarding/               # Onboarding flow
│       ├── _layout.tsx
│       ├── habit-library.tsx      # Habit selection from library
│       └── schedule.tsx           # Schedule configuration
├── src/                           # Source code and utilities
│   ├── ai/                        # AI engine and algorithms
│   │   ├── nudgeEngine.ts         # Core nudge generation logic
│   │   ├── clusteringConfig.ts   # Tunable clustering hyperparameters
│   │   ├── timeSeriesClusterSelector.ts # Time-series clustering ranker
│   │   ├── habitSelector.ts      # Habit selection logic
│   │   ├── constraints.ts        # Constraint definitions
│   │   └── suppressionManager.ts # Nudge suppression rules
│   ├── sensors/                   # Device sensor integrations
│   │   ├── locationSensor.ts     # GPS/location tracking
│   │   ├── motionSensor.ts       # Motion detection
│   │   ├── appUsageSensor.ts     # App usage tracking
│   │   └── calendarSensor.ts     # Calendar events
│   ├── storage/                   # Data persistence layer
│   │   ├── logStore.ts           # Activity logs
│   │   └── settingsStore.ts      # User settings
│   ├── tasks/                     # Background tasks
│   │   └── backgroundNudge.ts    # Background nudge handler
│   ├── constants/                 # Constants and config
│   │   ├── habits.ts             # Habit definitions
│   │   ├── geofences.ts          # Geofence coordinates
│   │   └── theme.ts              # Theme configuration
│   └── types/                     # TypeScript type definitions
├── assets/                        # Static assets
│   └── images/                    # App images and screenshots
├── app.json                       # Expo configuration
├── eas.json                       # EAS build configuration
├── tsconfig.json                  # TypeScript configuration
├── eslint.config.js              # ESLint configuration
├── scripts/                       # Utility scripts
│   └── evaluate-rankers.js       # Compare legacy bandit vs clustering on logs
└── package.json                   # Dependencies and scripts
```

## Development

### Available Scripts

```bash
# Start development server
npm start

# Start with iOS simulator
npm run ios

# Start with Android emulator
npm run android

# Type checking
npx tsc --noEmit

# Linting
npx eslint .

# Compare legacy bandit vs clustering on historical logs
npm run evaluate:rankers -- ./path/to/nudge-log.json

# Reset project (moves code to app-example, creates fresh app)
npm run reset-project
```

### Clustering Hyperparameters

Tune clustering behavior in `src/ai/clusteringConfig.ts`:

- `lookbackDays`
- `recencyHalfLifeDays`
- `minEventsForPersonalization`
- `maxClusterCount`

### Code Style

- **Language**: TypeScript
- **Formatter**: ESLint configured
- **File-based Routing**: Use Expo Router conventions
  - Screens in `app/` directory
  - Layouts use `_layout.tsx` naming
  - Dynamic routes use `[param].tsx` syntax

## Testing Features

### Testing the AI Engine

**Manual Nudge Triggering:**
```bash
# In the app, navigate to the Nudge screen
# The app supports manual nudge triggering for testing purposes
# Nudges show: habit name, suggested action, available alternatives, suppression warnings
```

**Testing Recommendation Adaptation:**
1. Select 3-5 habits during onboarding
2. Trigger multiple nudges via the Nudge screen
3. Skip some nudges and complete others
4. Observe habit recommendations at different times of day
5. Verify recommendations shift as more historical outcomes are logged

**Offline Ranker Evaluation:**
1. Export your nudge log JSON
2. Run: `npm run evaluate:rankers -- ./path/to/nudge-log.json`
3. Compare top-1 agreement rates for legacy bandit and clustering rankers

**Testing Suppression Rules:**
1. Create a calendar event marked as "High" stress
2. Trigger a nudge during that event—verify it's suppressed
3. Enable microphone access and activate microphone—verify nudges are suppressed
4. Set location to inside a classroom geofence—verify suppression

### Testing Sensors on Emulator

**Location Sensor:**
```bash
# iOS Simulator: Simulate location in Xcode
# Windows > Devices and Simulators > [Simulator] > Location
# Select a predefined location or custom coordinates

# Android Emulator: Use Extended Controls
# Tools > Extended controls > Location
# Set latitude, longitude, and altitude
```

**Motion Sensor (Accelerometer):**
```bash
# iOS Simulator: Simulate device orientation
# Device > Rotate Left/Right to trigger accelerometer

# Android Emulator: Not available in emulator
# Must test on physical device with `npx expo start` and Expo Go app
```

**Calendar Integration:**
```bash
# iOS Simulator: Add events to simulated calendar
# Use Contacts app in simulator to create calendar entries

# Android Emulator: Add events via Calendar app
# Not all calendar apps sync on emulator—test on physical device
```

**Microphone Status:**
```bash
# iOS: Grant microphone permission, then test voicemail or FaceTime recording
# Android: Use built-in Recorder app to activate microphone
# Note: Status detection is approximate; not guaranteed to work in all scenarios
```

### Testing App Usage (Android Only)

```bash
# Enable app usage stats collection
# Navigate multiple apps in foreground
# Check contextual suppression in src/ai/suppressionManager.ts logs
# Note: Requires `PACKAGE_USAGE_STATS` permission and is Android 5.1+
```

### Testing Data Export

```bash
# In Activity/History screen, tap "Export JSON"
# Verify JSON contains:
# - All selected habits with completion counts
# - All nudges sent, skipped, completed
# - User preferences and settings
# - Sensor data timestamps
```

## Deployment Considerations

### Pre-Deployment Checklist

**Sensor Preparation:**
- Verify all required permissions in `app.json` match platform requirements
- Test location services in target region (geofences may be inaccurate in some areas)
- Confirm calendar app integration works with target users' calendar providers
- Test microphone suppression in real-world classroom environments if targeting students

**AI Engine:**
- Tune clustering hyperparameters in `src/ai/clusteringConfig.ts`
- Tune suppression rules in `src/ai/suppressionManager.ts` for target use case
- Test with minimum 3-5 habits selected; clustering performs better with more history

**Performance:**
- Monitor battery usage with location services enabled
- Test on low-end devices (older Android/iOS versions)
- Verify app remains responsive with 100+ nudge entries in database
- Profile background task performance on target devices

**Privacy & Compliance:**
- Ensure all sensor usage is disclosed in privacy policy
- Verify compliance with GDPR/CCPA for location and usage data
- Document data retention policy (currently: infinite on local device)
- Implement data deletion mechanism if required by law

### Deployment by Platform

**iOS Deployment:**
1. Update permissions in `Info.plist` based on sensor needs
2. Tune clustering hyperparameters for your cohort
3. Test in TestFlight with real iOS devices (simulator limitations)
4. Address location throttling in iOS 13+
5. Verify motion detection works (only in foreground)
6. Test calendar integration with iCloud calendars

**Android Deployment:**
1. Request all runtime permissions explicitly
2. Handle `PACKAGE_USAGE_STATS` permission on Android 5.1+
3. Test geofencing on target Android versions (varies by manufacturer)
4. Verify app usage detection works reliably
5. Test with different calendar providers (Google Calendar, Samsung Calendar, etc.)
6. Ensure background tasks survive device sleep/doze mode

### Backend Considerations

Currently **no backend required**—all data is local. If adding backend in future:
- Establish encryption for data in transit
- Implement privacy-preserving aggregation for analytics
- Ensure nudge algorithm can be updated without app release
- Plan for A/B testing different clustering hyperparameter sets

### Monitoring Post-Deployment

**Key Metrics:**
- Nudge delivery rate (nudges sent vs. displayed)
- Nudge completion rate (user actions on nudges)
- Habit adherence by type
- Sensor failure rates by platform
- Crash reports related to background tasks

**Troubleshooting Common Issues:**
- If nudges stop appearing: Check sensor permissions and battery optimization settings
- If AI recommendations seem random: Verify `minEventsForPersonalization` and lookback settings in `src/ai/clusteringConfig.ts`
- If location suppression fails: Confirm geofences are correctly configured
- If calendar events don't sync: Verify calendar provider support on target device

## Building for Production

### Build Configuration

Configuration is defined in `eas.json` for iOS and Android builds.

### Android Build

```bash
# Build for Android
eas build -p android

# Build AAB for Google Play
eas build -p android --release
```

See [EAS Build Documentation](https://docs.expo.dev/build/introduction/) for detailed instructions.

## Troubleshooting

### Common Issues

| Issue | Solution |
|-------|----------|
| **Dependencies not installed** | Run `npm install` and `pod install` (iOS) |
| **Port 8081 already in use** | Kill process: `lsof -ti:8081 \| xargs kill -9` |
| **iOS build fails** | Clear Xcode cache: `rm -rf ~/Library/Developer/Xcode/DerivedData/*` |
| **Android build fails** | Clear Gradle cache: `rm -rf ~/.gradle/caches` |
| **Sensor permissions denied** | Check `app.json` permissions and grant in app settings |
| **TypeScript errors** | Run `npx tsc --noEmit` to identify issues |

### Reset the Project

If you encounter persistent issues, reset the project:

```bash
npm run reset-project
```

This moves starter code to `app-example/` and creates a fresh `app/` directory.

### Enable Debug Logging

```bash
# Run with verbose logging
npx expo start --clear
```

## Additional Resources

- [Expo Documentation](https://docs.expo.dev/)
- [React Native Documentation](https://reactnative.dev/)
- [Expo Router Guide](https://docs.expo.dev/router/introduction/)
- [EAS Build Guide](https://docs.expo.dev/build/introduction/)
- [TypeScript Handbook](https://www.typescriptlang.org/docs/)

---

