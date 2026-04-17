import { Stack } from 'expo-router';
import { Colors } from '../../src/constants/theme';

export default function OnboardingLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.background },
        headerTintColor: Colors.textDark,
        headerTitleStyle: { fontWeight: '500', fontSize: 14 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: Colors.background },
        headerBackTitle: '',
      }}
    >
      <Stack.Screen
        name="habit-library"
        options={{ title: 'Onboarding', headerBackVisible: false, headerBackTitle: '' }}
      />
      <Stack.Screen name="schedule" options={{ title: '', headerBackTitle: '' }} />
    </Stack>
  );
}
