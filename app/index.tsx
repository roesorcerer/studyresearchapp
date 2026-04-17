import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { Colors } from '../src/constants/theme';
import { getSettings } from '../src/storage/settingsStore';

export default function Index() {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkOnboarding();
  }, []);

  const checkOnboarding = async () => {
    try {
      const settings = await getSettings();
      if (settings.onboardingComplete) {
        router.replace('/home');
      } else {
        router.replace('/onboarding/habit-library');
      }
    } catch {
      router.replace('/onboarding/habit-library');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>CMHT</Text>
      <Text style={styles.subtitle}>Contextual Micro-Habit Teammate</Text>
      {loading && <ActivityIndicator color={Colors.primary} style={{ marginTop: 20 }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: Colors.primary,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.textMuted,
  },
});
