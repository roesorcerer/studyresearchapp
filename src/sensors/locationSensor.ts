import { LocationId } from '../types';

// Current location state — updated by the geofence task in backgroundNudge.ts.
// This module is a thin accessor layer. All task registration and geofence
// handling lives in backgroundNudge.ts to keep the wakeup → evaluate chain
// in a single file.

let currentLocation: LocationId = 'other';

export function getCurrentLocation(): LocationId {
  return currentLocation;
}

export function setCurrentLocation(loc: LocationId): void {
  currentLocation = loc;
}
