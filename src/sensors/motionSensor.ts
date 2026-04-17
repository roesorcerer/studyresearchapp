import { Accelerometer } from 'expo-sensors';

const MOVEMENT_THRESHOLD = 0.15; // g-force delta to consider as movement
const POLL_INTERVAL = 10000; // 10 seconds

let stationaryMinutes = 0;
let lastMagnitude = 0;
let isMoving = false;
let subscription: ReturnType<typeof Accelerometer.addListener> | null = null;
let intervalId: ReturnType<typeof setInterval> | null = null;

export function getStationaryMinutes(): number {
  return stationaryMinutes;
}

export function getIsMoving(): boolean {
  return isMoving;
}

export function resetStationaryTimer(): void {
  stationaryMinutes = 0;
}

export async function startMotionSensing(): Promise<void> {
  const { status } = await Accelerometer.getPermissionsAsync();
  if (status !== 'granted') {
    const { status: newStatus } = await Accelerometer.requestPermissionsAsync();
    if (newStatus !== 'granted') return;
  }

  Accelerometer.setUpdateInterval(POLL_INTERVAL);

  subscription = Accelerometer.addListener((data) => {
    const magnitude = Math.sqrt(data.x ** 2 + data.y ** 2 + data.z ** 2);
    const delta = Math.abs(magnitude - lastMagnitude);

    if (delta > MOVEMENT_THRESHOLD) {
      // Device moved significantly
      isMoving = true;
      stationaryMinutes = 0;
    } else {
      isMoving = false;
    }

    lastMagnitude = magnitude;
  });

  // Increment stationary minutes every 60 seconds
  intervalId = setInterval(() => {
    if (!isMoving) {
      stationaryMinutes += 1;
    }
  }, 60000);
}

export function stopMotionSensing(): void {
  subscription?.remove();
  subscription = null;
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
