import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { Colors } from '../src/constants/theme';
import {
  setupNotifications,
  requestNotificationPermissions,
} from '../src/tasks/backgroundNudge';

export default function RootLayout() {
  useEffect(() => {
    // Register the foreground notification handler and prompt for permission.
    // Both are no-ops in Expo Go (where expo-notifications can't deliver in SDK 53+).
    (async () => {
      await setupNotifications();
      await requestNotificationPermissions();
    })();
  }, []);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.background },
        headerTintColor: Colors.textDark,
        headerTitleStyle: { fontWeight: '500', fontSize: 14 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: Colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen
        name="onboarding"
        options={{ headerShown: false }}
      />
      <Stack.Screen name="home" options={{ title: 'CMHT', headerBackVisible: false }} />
      <Stack.Screen name="nudge" options={{ title: 'Nudge', presentation: 'modal' }} />
      <Stack.Screen name="activity" options={{ title: 'Activity', headerBackVisible: false }} />
      <Stack.Screen name="history" options={{ title: 'History' }} />
      <Stack.Screen name="+not-found" options={{ title: 'Not Found' }} />
    </Stack>
  );
}
