import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
} from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { Colors, Spacing, Radius, Font } from '../src/constants/theme';
import { getSettings } from '../src/storage/settingsStore';
import { logNudgeEvent } from '../src/storage/logStore';
import { selectHabit } from '../src/ai/habitSelector';
import { getSuppressedHabits, recordDismissalForSuppression } from '../src/ai/suppressionManager';
import { buildWhyNowText } from '../src/ai/nudgeEngine';
import { buildSensorContext } from '../src/tasks/backgroundNudge';
import { getHabitById } from '../src/constants/habits';
import { HabitId, SensorContext } from '../src/types';
import { generateNudgeMessage, getGeminiApiKey, NudgeMessage } from '../src/ai/geminiMessageGenerator';
import { requestNotificationPermissions } from '../src/tasks/backgroundNudge';

// expo-notifications can't deliver in Expo Go on SDK 53+, so lazy-load and gate.
const isExpoGo = Constants.executionEnvironment === 'storeClient';

export default function NudgeCardScreen() {
  const [primaryHabit, setPrimaryHabit] = useState<HabitId | null>(null);
  const [alternatives, setAlternatives] = useState<HabitId[]>([]);
  const [context, setContext] = useState<SensorContext | null>(null);
  const [whyNow, setWhyNow] = useState('');
  const [aiMessage, setAiMessage] = useState<NudgeMessage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadNudge();
  }, []);

  const loadNudge = async () => {
    const settings = await getSettings();
    const ctx = await buildSensorContext();
    setContext(ctx);
    setWhyNow(buildWhyNowText(ctx));

    const suppressed = await getSuppressedHabits(ctx.location);
    const ranking = await selectHabit(
      settings.selectedHabits,
      ctx.location,
      ctx.eventStress,
      suppressed
    );

    if (ranking) {
      setPrimaryHabit(ranking.primary);
      setAlternatives(ranking.alternatives);

      // Generate AI-tailored notification preview (same logic as real nudge)
      const msg = await generateNudgeMessage(ranking.primary, ctx, getGeminiApiKey());
      setAiMessage(msg);

      // Fire a real system notification so the user can verify delivery end-to-end.
      // Skipped in Expo Go where expo-notifications can't deliver on SDK 53+.
      await fireRealNotification(msg, ranking.primary, ranking.alternatives);
    }
    setLoading(false);
  };

  const fireRealNotification = async (
    msg: NudgeMessage,
    habitId: HabitId,
    alts: HabitId[],
  ) => {
    if (isExpoGo) {
      console.log('[CMHT] Skipping real notification — running in Expo Go');
      return;
    }
    try {
      const granted = await requestNotificationPermissions();
      if (!granted) {
        console.warn('[CMHT] Notification permission not granted — preview only');
        return;
      }
      const Notifications = await import('expo-notifications');
      await Notifications.scheduleNotificationAsync({
        content: {
          title: msg.title,
          body: msg.body,
          data: {
            habitId,
            alternatives: alts,
            _cmht_test: true,
          },
          sound: false,
        },
        trigger: null, // immediate
      });
    } catch (err) {
      console.warn('[CMHT] Failed to fire test notification:', err);
    }
  };

  const handleStart = async (habitId: HabitId) => {
    if (!context) return;

    const nudge = await logNudgeEvent({
      timestamp: new Date().toISOString(),
      location: context.location,
      stationary_min: context.stationaryMinutes,
      app_id: context.appId,
      app_open_min: context.appOpenMinutes,
      next_event_min: context.nextEventMinutes,
      event_stress: context.eventStress,
      habit_suggested: habitId,
      outcome: 'completed', // will be updated in activity screen
      duration_sec: 0,
    });

    router.push({
      pathname: '/activity',
      params: {
        habitId,
        nudgeId: nudge.nudge_id.toString(),
        location: context.location,
      },
    });
  };

  const handleSkip = async () => {
    if (!primaryHabit || !context) return;

    // Log the skipped nudge
    await logNudgeEvent({
      timestamp: new Date().toISOString(),
      location: context.location,
      stationary_min: context.stationaryMinutes,
      app_id: context.appId,
      app_open_min: context.appOpenMinutes,
      next_event_min: context.nextEventMinutes,
      event_stress: context.eventStress,
      habit_suggested: primaryHabit,
      outcome: 'skipped',
      duration_sec: 0,
    });

    // Check suppression
    await recordDismissalForSuppression(
      primaryHabit,
      context.location,
      context.isMoving
    );

    router.back();
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Preparing nudge...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!primaryHabit) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>No habits available right now.</Text>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backButtonText}>Go back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const habit = getHabitById(primaryHabit);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.title}>Time for a reset</Text>

        {/* AI notification preview */}
        {aiMessage && (
          <View style={styles.aiPreviewCard}>
            <Text style={styles.aiPreviewLabel}>📲 Notification preview (Gemini)</Text>
            <Text style={styles.aiPreviewTitle}>{aiMessage.title}</Text>
            <Text style={styles.aiPreviewBody}>{aiMessage.body}</Text>
          </View>
        )}

        {/* Main nudge card */}
        <View style={styles.nudgeCard}>
          <View style={styles.habitIconWrap}>
            <Text style={styles.habitEmoji}>{habit?.emoji}</Text>
          </View>
          <Text style={styles.habitName}>{habit?.name}</Text>
          <Text style={styles.whyNowText}>{whyNow}</Text>

          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.startButton}
              onPress={() => handleStart(primaryHabit)}
            >
              <Text style={styles.startButtonText}>Start →</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.skipButton} onPress={handleSkip}>
              <Text style={styles.skipButtonText}>Skip</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.divider} />

        {/* Alternatives */}
        {alternatives.length > 0 && (
          <View style={styles.altSection}>
            <Text style={styles.altLabel}>Also available</Text>
            <View style={styles.altRow}>
              {alternatives.map((altId) => {
                const alt = getHabitById(altId);
                return (
                  <TouchableOpacity
                    key={altId}
                    style={styles.altChip}
                    onPress={() => handleStart(altId)}
                  >
                    <Text style={styles.altChipText}>
                      {alt?.emoji} {alt?.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        <View style={styles.divider} />

        {/* Safety note */}
        <Text style={styles.safetyNote}>
          🔕 No nudge if mic active or in lecture
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  container: { flex: 1 },
  content: { padding: Spacing.lg, paddingBottom: 40 },
  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { fontSize: Font.base, color: Colors.textMuted },
  backButton: {
    marginTop: Spacing.md,
    padding: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  backButtonText: { fontSize: Font.sm, color: Colors.textMuted },
  title: {
    fontSize: Font.lg,
    fontWeight: '600',
    color: Colors.textDark,
    marginBottom: Spacing.sm,
  },
  nudgeCard: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 0.5,
    borderColor: Colors.border,
    gap: 6,
  },
  habitIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 7,
    backgroundColor: Colors.tealLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  habitEmoji: { fontSize: 16 },
  habitName: { fontSize: Font.md, fontWeight: '500', color: Colors.textDark },
  whyNowText: {
    fontSize: Font.sm,
    color: Colors.textDark,
    lineHeight: 18,
    backgroundColor: Colors.tealLight,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },
  buttonRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  startButton: {
    flex: 1,
    backgroundColor: Colors.teal,
    borderRadius: Radius.sm,
    padding: 10,
    alignItems: 'center',
  },
  startButtonText: { color: '#fff', fontSize: Font.sm, fontWeight: '500' },
  skipButton: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 0.5,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: 10,
    alignItems: 'center',
  },
  skipButtonText: { fontSize: Font.sm, color: Colors.textMuted },
  divider: { height: 0.5, backgroundColor: Colors.border, marginVertical: Spacing.md },
  altSection: {
    backgroundColor: Colors.background,
    borderRadius: 7,
    padding: Spacing.sm,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  altLabel: { fontSize: Font.sm, color: Colors.textMuted, marginBottom: 4 },
  altRow: { flexDirection: 'row', gap: 4 },
  altChip: {
    backgroundColor: Colors.greyLight,
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  altChipText: { fontSize: Font.sm, color: Colors.grey, fontWeight: '500' },
  safetyNote: { fontSize: 11, color: '#E24B4A' },
  aiPreviewCard: {
    backgroundColor: '#EEF4FF',
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: '#5B8CF8',
  },
  aiPreviewLabel: {
    fontSize: Font.xs,
    color: '#5B8CF8',
    fontWeight: '600',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  aiPreviewTitle: {
    fontSize: Font.base,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 2,
  },
  aiPreviewBody: {
    fontSize: Font.sm,
    color: Colors.textMuted,
  },
});
