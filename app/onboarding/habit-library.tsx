import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
} from 'react-native';
import { router } from 'expo-router';
import { Colors, Spacing, Radius, Font } from '../../src/constants/theme';
import { HABITS } from '../../src/constants/habits';
import { HabitId } from '../../src/types';
import { setSelectedHabits } from '../../src/storage/settingsStore';

export default function HabitLibraryScreen() {
  const [selected, setSelected] = useState<HabitId[]>([]);

  const toggle = (id: HabitId) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((h) => h !== id) : [...prev, id]
    );
  };

  const isValid = selected.length >= 3 && selected.length <= 5;

  const handleNext = async () => {
    if (!isValid) return;
    await setSelectedHabits(selected);
    router.push('/onboarding/schedule');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>1 of 3</Text>
          </View>
        </View>

        {/* Progress bar */}
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: '33%' }]} />
        </View>

        <Text style={styles.title}>Pick your habits</Text>
        <Text style={styles.subtitle}>
          Choose 3–5 to personalise your nudges.
        </Text>

        <View style={styles.divider} />

        {/* Habit list */}
        {HABITS.map((habit) => {
          const isSelected = selected.includes(habit.id);
          return (
            <TouchableOpacity
              key={habit.id}
              style={[
                styles.habitRow,
                isSelected && styles.habitRowSelected,
                !isSelected && styles.habitRowUnselected,
              ]}
              onPress={() => toggle(habit.id)}
              activeOpacity={0.7}
            >
              <View style={styles.habitInfo}>
                <Text style={styles.habitName}>{habit.name}</Text>
                <Text style={styles.habitDuration}>{habit.durationSec} sec</Text>
              </View>
              <Text style={[styles.habitAction, isSelected && styles.habitActionSelected]}>
                {isSelected ? '✓' : '+'}
              </Text>
            </TouchableOpacity>
          );
        })}

        <View style={{ flex: 1, minHeight: 20 }} />

        {/* Selection count */}
        <Text style={styles.selectionHint}>
          {selected.length} selected{' '}
          {selected.length < 3 ? `(need ${3 - selected.length} more)` : ''}
        </Text>

        {/* Next button */}
        <TouchableOpacity
          style={[styles.nextButton, !isValid && styles.nextButtonDisabled]}
          onPress={handleNext}
          disabled={!isValid}
        >
          <Text style={styles.nextButtonText}>Next →</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    flex: 1,
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: 40,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginBottom: Spacing.sm,
  },
  badge: {
    backgroundColor: Colors.purpleLight,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  badgeText: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: Colors.purpleDark,
  },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: Colors.border,
    marginBottom: Spacing.md,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: Colors.primary,
  },
  title: {
    fontSize: Font.lg,
    fontWeight: '600',
    color: Colors.textDark,
    marginBottom: Spacing.xs,
  },
  subtitle: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },
  divider: {
    height: 0.5,
    backgroundColor: Colors.border,
    marginVertical: Spacing.sm,
  },
  habitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    marginBottom: Spacing.sm,
    borderWidth: 1.5,
  },
  habitRowSelected: {
    backgroundColor: Colors.tealLight,
    borderColor: Colors.teal,
  },
  habitRowUnselected: {
    backgroundColor: Colors.background,
    borderColor: Colors.border,
    opacity: 0.7,
  },
  habitInfo: {
    flex: 1,
  },
  habitName: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: Colors.textDark,
  },
  habitDuration: {
    fontSize: Font.sm,
    color: Colors.textMuted,
  },
  habitAction: {
    fontSize: Font.sm,
    color: Colors.textMuted,
  },
  habitActionSelected: {
    color: Colors.teal,
    fontWeight: '500',
  },
  selectionHint: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  nextButton: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    padding: 14,
    alignItems: 'center',
  },
  nextButtonDisabled: {
    opacity: 0.4,
  },
  nextButtonText: {
    color: '#fff',
    fontSize: Font.md,
    fontWeight: '500',
  },
});
