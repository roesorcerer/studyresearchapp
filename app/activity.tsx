import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Colors, Spacing, Radius, Font } from '../src/constants/theme';
import { getHabitById } from '../src/constants/habits';
import { updateLastNudgeOutcome } from '../src/storage/logStore';
import { resetConsecutiveDismissals } from '../src/ai/suppressionManager';
import { HabitId, LocationId } from '../src/types';

export default function ActivityScreen() {
  const params = useLocalSearchParams<{
    habitId: string;
    nudgeId: string;
    location: string;
  }>();

  const habitId = params.habitId as HabitId;
  const nudgeId = parseInt(params.nudgeId, 10);
  const location = params.location as LocationId | 'other';
  const habit = getHabitById(habitId);

  const [timeLeft, setTimeLeft] = useState(habit?.durationSec ?? 60);
  const [currentPhaseIndex, setCurrentPhaseIndex] = useState(0);
  const [phaseTimeLeft, setPhaseTimeLeft] = useState(0);
  const [isComplete, setIsComplete] = useState(false);
  const [isRunning, setIsRunning] = useState(true);

  const elapsedRef = useRef(0);
  const totalDuration = habit?.durationSec ?? 60;
  const phases = habit?.phases ?? [{ label: 'Go', durationSec: totalDuration }];

  // Initialize phase timing
  useEffect(() => {
    if (phases.length > 0) {
      setPhaseTimeLeft(phases[0].durationSec);
    }
  }, []);

  // Timer logic
  useEffect(() => {
    if (!isRunning || isComplete) return;

    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleCompletion();
          return 0;
        }
        return prev - 1;
      });

      elapsedRef.current += 1;

      setPhaseTimeLeft((prev) => {
        if (prev <= 1) {
          // Move to next phase
          setCurrentPhaseIndex((pi) => {
            const next = pi + 1;
            if (next < phases.length) {
              // Use box breathing cycling: repeat phases for the total duration
              setPhaseTimeLeft(phases[next % phases.length].durationSec);
              return next;
            }
            // If we run out of phases, cycle back
            setPhaseTimeLeft(phases[0].durationSec);
            return 0;
          });
          return phases[0]?.durationSec ?? 4;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isRunning, isComplete]);

  const handleCompletion = async () => {
    setIsComplete(true);
    setIsRunning(false);

    await updateLastNudgeOutcome(nudgeId, 'completed', totalDuration);
    await resetConsecutiveDismissals(habitId, location);
  };

  const handleStop = async () => {
    setIsRunning(false);
    setIsComplete(true);
    const elapsed = elapsedRef.current;

    await updateLastNudgeOutcome(nudgeId, 'stopped_early', elapsed);
  };

  const handleDone = () => {
    router.replace('/home');
  };

  const progress = totalDuration > 0 ? (totalDuration - timeLeft) / totalDuration : 0;
  const currentPhase = phases[currentPhaseIndex % phases.length];

  // Circle progress calculation
  const circumference = 2 * Math.PI * 29;
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.headerRow}>
          <Text style={styles.stepLabel}>06 · Activity</Text>
          <Text style={styles.durationLabel}>{totalDuration} sec</Text>
        </View>

        <Text style={styles.title}>{habit?.name}</Text>

        {!isComplete ? (
          <>
            {/* Timer circle */}
            <View style={styles.timerWrap}>
              <View style={styles.timerCircle}>
                <Text style={styles.timerValue}>{timeLeft}</Text>
                <Text style={styles.timerUnit}>sec</Text>
              </View>
              {/* Simple progress ring using a border trick */}
              <View
                style={[
                  styles.progressRing,
                  {
                    borderTopColor: progress > 0.25 ? Colors.teal : Colors.border,
                    borderRightColor: progress > 0.5 ? Colors.teal : Colors.border,
                    borderBottomColor: progress > 0.75 ? Colors.teal : Colors.border,
                    borderLeftColor: progress > 0 ? Colors.teal : Colors.border,
                  },
                ]}
              />
            </View>

            {/* Current phase */}
            <Text style={styles.phaseLabel}>▲ {currentPhase.label}</Text>

            {/* Phase indicators */}
            <View style={styles.phaseRow}>
              {phases.map((phase, i) => (
                <View key={i} style={styles.phaseIndicator}>
                  <View
                    style={[
                      styles.phaseBar,
                      {
                        backgroundColor:
                          i <= currentPhaseIndex % phases.length
                            ? Colors.teal
                            : Colors.border,
                      },
                    ]}
                  />
                  <Text
                    style={[
                      styles.phaseBarLabel,
                      {
                        color:
                          i === currentPhaseIndex % phases.length
                            ? Colors.teal
                            : Colors.textMuted,
                      },
                    ]}
                  >
                    {phase.label.substring(0, 4)}
                  </Text>
                </View>
              ))}
            </View>

            {/* Control buttons */}
            <View style={styles.controlRow}>
              <TouchableOpacity style={styles.stopBtn} onPress={handleStop}>
                <Text style={styles.stopBtnText}>Stop</Text>
              </TouchableOpacity>
              <View style={styles.timeLeftBtn}>
                <Text style={styles.timeLeftBtnText}>{timeLeft}s left</Text>
              </View>
            </View>
          </>
        ) : (
          <>
            {/* Completion state */}
            <View style={styles.doneCircle}>
              <Text style={styles.doneCheck}>✓</Text>
            </View>

            <Text style={styles.doneTitle}>Nice reset.</Text>

            <View style={styles.logPreview}>
              <Text style={styles.logPreviewText}>
                app: {params.habitId?.replace('_', ' ')}
                {'\n'}outcome:{' '}
                <Text style={{ color: Colors.teal }}>
                  {timeLeft === 0 ? 'completed' : 'stopped_early'}
                </Text>
              </Text>
            </View>

            <TouchableOpacity style={styles.doneButton} onPress={handleDone}>
              <Text style={styles.doneButtonText}>Done</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  container: { flex: 1, padding: Spacing.lg },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  stepLabel: { fontSize: Font.sm, color: Colors.textMuted },
  durationLabel: { fontSize: Font.sm, color: Colors.textMuted },
  title: {
    fontSize: Font.lg,
    fontWeight: '600',
    color: Colors.textDark,
    marginBottom: Spacing.lg,
  },
  timerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: Spacing.xl,
    position: 'relative',
  },
  timerCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  progressRing: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 5,
    transform: [{ rotate: '-90deg' }],
  },
  timerValue: { fontSize: 24, fontWeight: '500', color: Colors.textDark },
  timerUnit: { fontSize: Font.sm, color: Colors.textMuted },
  phaseLabel: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: Colors.teal,
    textAlign: 'center',
    marginBottom: Spacing.md,
  },
  phaseRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginBottom: Spacing.xl,
  },
  phaseIndicator: { alignItems: 'center', gap: 3 },
  phaseBar: {
    width: 24,
    height: 3,
    borderRadius: 2,
  },
  phaseBarLabel: { fontSize: Font.sm },
  controlRow: {
    flexDirection: 'row',
    gap: 6,
  },
  stopBtn: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 0.5,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: 10,
    alignItems: 'center',
  },
  stopBtnText: { fontSize: Font.sm, color: Colors.textMuted },
  timeLeftBtn: {
    flex: 2,
    backgroundColor: Colors.teal,
    borderRadius: Radius.sm,
    padding: 10,
    alignItems: 'center',
  },
  timeLeftBtnText: { color: '#fff', fontSize: Font.sm, fontWeight: '500' },
  doneCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.tealLight,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginVertical: Spacing.md,
  },
  doneCheck: { fontSize: 22, color: Colors.teal },
  doneTitle: {
    fontSize: Font.md,
    fontWeight: '500',
    color: Colors.textDark,
    textAlign: 'center',
    marginBottom: Spacing.md,
  },
  logPreview: {
    backgroundColor: Colors.background,
    borderRadius: 7,
    padding: Spacing.sm,
    borderWidth: 0.5,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  logPreviewText: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    fontFamily: 'monospace',
    lineHeight: 18,
  },
  doneButton: {
    backgroundColor: Colors.surface,
    borderWidth: 0.5,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: 12,
    alignItems: 'center',
    marginTop: 'auto',
  },
  doneButtonText: { fontSize: Font.sm, color: Colors.textMuted },
});
