import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  SafeAreaView,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import { Colors, Spacing, Radius, Font } from '../../src/constants/theme';
import { CalendarEvent, StressLevel, LocationId } from '../../src/types';
import { getSettings, addEvent, removeEvent, updateSettings } from '../../src/storage/settingsStore';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const CALENDAR_START_HOUR = 0;
const CALENDAR_HOUR_COUNT = 24;
const CALENDAR_END_HOUR = CALENDAR_START_HOUR + CALENDAR_HOUR_COUNT;
const CALENDAR_VISIBLE_HOUR_COUNT = 8;
const INITIAL_SCROLL_HOUR = 8;
const HOUR_SLOT_HEIGHT = 44;
const CALENDAR_HEIGHT = CALENDAR_HOUR_COUNT * HOUR_SLOT_HEIGHT;
const CALENDAR_VIEWPORT_HEIGHT = CALENDAR_VISIBLE_HOUR_COUNT * HOUR_SLOT_HEIGHT;

function parseTimeToMinutes(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return hours * 60 + minutes;
}

function formatHour(hour24: number): string {
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}${suffix}`;
}

function getStressPalette(level: StressLevel) {
  if (level === 'high') {
    return {
      backgroundColor: Colors.redLight,
      borderColor: '#F09595',
      textColor: Colors.redDark,
    };
  }
  if (level === 'med') {
    return {
      backgroundColor: Colors.amberLight,
      borderColor: Colors.amber,
      textColor: Colors.amberDark,
    };
  }
  return {
    backgroundColor: Colors.tealLight,
    borderColor: Colors.teal,
    textColor: Colors.tealDark,
  };
}

function getEventPlacement(event: CalendarEvent): { top: number; height: number } | null {
  const startMin = parseTimeToMinutes(event.startTime);
  const endMin = parseTimeToMinutes(event.endTime);
  if (startMin === null || endMin === null || endMin <= startMin) return null;

  const windowStart = CALENDAR_START_HOUR * 60;
  const windowEnd = CALENDAR_END_HOUR * 60;
  const clampedStart = Math.max(startMin, windowStart);
  const clampedEnd = Math.min(endMin, windowEnd);

  if (clampedEnd <= clampedStart) return null;

  const top = ((clampedStart - windowStart) / 60) * HOUR_SLOT_HEIGHT;
  const height = Math.max(((clampedEnd - clampedStart) / 60) * HOUR_SLOT_HEIGHT, 22);

  return { top, height };
}

export default function ScheduleScreen() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [showForm, setShowForm] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  const [stressLevel, setStressLevel] = useState<StressLevel>('med');
  const [locationTag, setLocationTag] = useState<LocationId | undefined>(undefined);

  useEffect(() => {
    loadEvents();
  }, []);

  const loadEvents = async () => {
    const settings = await getSettings();
    setEvents(settings.events);
  };

  const toggleDay = (day: number) => {
    setRepeatDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSaveEvent = async () => {
    if (!name.trim()) {
      Alert.alert('Error', 'Please enter an event name.');
      return;
    }

    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);

    if (startMin === null || endMin === null) {
      Alert.alert('Error', 'Use 24-hour time in HH:mm format, for example 09:30.');
      return;
    }
    if (endMin <= startMin) {
      Alert.alert('Error', 'End time must be later than start time.');
      return;
    }
    if (startMin < 0 || endMin > CALENDAR_END_HOUR * 60) {
      Alert.alert(
        'Error',
        'Please choose times between 00:00 and 23:59.'
      );
      return;
    }

    if (repeatDays.length === 0) {
      Alert.alert('Error', 'Please select at least one day.');
      return;
    }

    const event: CalendarEvent = {
      id: Date.now().toString(),
      name: name.trim(),
      startTime,
      endTime,
      repeatDays,
      locationTag,
      stressLevel,
    };

    await addEvent(event);
    setEvents((prev) => [...prev, event]);
    resetForm();
  };

  const handleDeleteEvent = async (id: string) => {
    await removeEvent(id);
    setEvents((prev) => prev.filter((e) => e.id !== id));
  };

  const resetForm = () => {
    setName('');
    setStartTime('09:00');
    setEndTime('10:00');
    setRepeatDays([]);
    setStressLevel('med');
    setLocationTag(undefined);
    setShowForm(false);
  };

  const handleNext = async () => {
    await updateSettings({
      onboardingComplete: true,
    });
    router.replace('/home');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>2 of 2</Text>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: '66%' }]} />
        </View>

        <Text style={styles.title}>Weekly calendar</Text>
        <Text style={styles.subtitle}>
          Add activities like calendar entries. Swipe up or down to browse different times.
        </Text>

        <View style={styles.calendarCard}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <ScrollView
              style={styles.calendarViewport}
              showsVerticalScrollIndicator
              contentOffset={{ x: 0, y: INITIAL_SCROLL_HOUR * HOUR_SLOT_HEIGHT }}
            >
              <View style={styles.weekRow}>
                {DAYS.map((day, dayIndex) => {
                  const dayEvents = events.filter((event) =>
                    event.repeatDays.includes(dayIndex)
                  );

                  return (
                    <View key={day} style={styles.dayColumn}>
                      <View style={styles.dayHeader}>
                        <Text style={styles.dayHeaderText}>{day}</Text>
                      </View>

                      <View style={styles.timeline}>
                        {Array.from({ length: CALENDAR_HOUR_COUNT + 1 }, (_, hourIndex) => {
                          const top = hourIndex * HOUR_SLOT_HEIGHT;
                          return (
                            <View key={`${day}-line-${hourIndex}`} style={[styles.hourLine, { top }]}> 
                              {hourIndex < CALENDAR_HOUR_COUNT && (
                                <Text style={styles.hourLabel}>
                                  {formatHour(CALENDAR_START_HOUR + hourIndex)}
                                </Text>
                              )}
                            </View>
                          );
                        })}

                        {dayEvents.map((event) => {
                          const placement = getEventPlacement(event);
                          if (!placement) return null;

                          const palette = getStressPalette(event.stressLevel);

                          return (
                            <View
                              key={`${day}-${event.id}`}
                              style={[
                                styles.eventBlock,
                                {
                                  top: placement.top,
                                  height: placement.height,
                                  backgroundColor: palette.backgroundColor,
                                  borderColor: palette.borderColor,
                                },
                              ]}
                            >
                              <Text style={[styles.eventBlockName, { color: palette.textColor }]} numberOfLines={1}>
                                {event.name}
                              </Text>
                              <Text style={[styles.eventBlockTime, { color: palette.textColor }]} numberOfLines={1}>
                                {event.startTime} - {event.endTime}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </ScrollView>
        </View>

        {/* Event list */}
        {events.length > 0 ? (
          <View style={styles.eventList}>
            <Text style={styles.eventListTitle}>Added activities</Text>
            {events.map((event) => (
              <View key={event.id} style={styles.eventItem}>
                <View style={styles.eventHeader}>
                  <Text style={styles.eventName}>{event.name}</Text>
                  <TouchableOpacity onPress={() => handleDeleteEvent(event.id)}>
                    <Text style={styles.deleteBtn}>×</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.eventDetail}>
                  {event.startTime} – {event.endTime} ·{' '}
                  {event.repeatDays.map((d) => DAY_LETTERS[d]).join(' · ')}
                </Text>
                <View style={styles.stressChip}>
                  <Text style={styles.stressChipText}>
                    {event.stressLevel === 'high' ? '😰 High' : event.stressLevel === 'med' ? '😐 Med' : '😌 Low'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateText}>No activities yet. Tap “Add event” to place one on the week view.</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.addButton}
          onPress={() => setShowForm(true)}
        >
          <Text style={styles.addButtonText}>+ Add event</Text>
        </TouchableOpacity>

        <View style={{ flex: 1, minHeight: 20 }} />

        <TouchableOpacity style={styles.nextButton} onPress={handleNext}>
          <Text style={styles.nextButtonText}>Complete onboarding</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={showForm}
        transparent
        animationType="slide"
        onRequestClose={resetForm}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFillObject}
            activeOpacity={1}
            onPress={resetForm}
          />

          <View style={styles.modalSheet}>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <View style={styles.formCard}>
                <Text style={styles.formTitle}>Add event</Text>

                <TextInput
                  style={styles.input}
                  placeholder="Event name"
                  placeholderTextColor={Colors.textMuted}
                  value={name}
                  onChangeText={setName}
                />

                <View style={styles.timeRow}>
                  <View style={styles.timeField}>
                    <Text style={styles.fieldLabel}>Start</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="09:00"
                      placeholderTextColor={Colors.textMuted}
                      value={startTime}
                      onChangeText={setStartTime}
                    />
                  </View>
                  <View style={styles.timeField}>
                    <Text style={styles.fieldLabel}>End</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="10:00"
                      placeholderTextColor={Colors.textMuted}
                      value={endTime}
                      onChangeText={setEndTime}
                    />
                  </View>
                </View>

                <Text style={styles.fieldLabel}>Repeats</Text>
                <View style={styles.dayRow}>
                  {DAYS.map((day, i) => (
                    <TouchableOpacity
                      key={i}
                      style={[
                        styles.dayChip,
                        repeatDays.includes(i) && styles.dayChipSelected,
                      ]}
                      onPress={() => toggleDay(i)}
                    >
                      <Text
                        style={[
                          styles.dayChipText,
                          repeatDays.includes(i) && styles.dayChipTextSelected,
                        ]}
                      >
                        {day[0]}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.fieldLabel}>Location</Text>
                <View style={styles.stressRow}>
                  {([undefined, 'library', 'cafe', 'lecture_hall'] as (LocationId | undefined)[]).map((loc) => (
                    <TouchableOpacity
                      key={loc ?? 'none'}
                      style={[
                        styles.stressBtn,
                        locationTag === loc && styles.stressBtnActive,
                      ]}
                      onPress={() => setLocationTag(loc)}
                    >
                      <Text
                        style={[
                          styles.stressBtnText,
                          locationTag === loc && styles.stressBtnTextActive,
                        ]}
                      >
                        {loc === 'library' ? '📚 Lib' : loc === 'cafe' ? '☕ Café' : loc === 'lecture_hall' ? '🏛 Hall' : 'None'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={styles.divider} />
                <Text style={styles.fieldLabel}>How stressful?</Text>
                <View style={styles.stressRow}>
                  {(['high', 'med', 'low'] as StressLevel[]).map((level) => (
                    <TouchableOpacity
                      key={level}
                      style={[
                        styles.stressBtn,
                        stressLevel === level && (level === 'high' ? styles.stressBtnHigh : styles.stressBtnActive),
                      ]}
                      onPress={() => setStressLevel(level)}
                    >
                      <Text
                        style={[
                          styles.stressBtnText,
                          stressLevel === level && (level === 'high' ? styles.stressBtnTextHigh : styles.stressBtnTextActive),
                        ]}
                      >
                        {level === 'high' ? '😰 High' : level === 'med' ? '😐 Med' : '😌 Low'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity style={styles.saveButton} onPress={handleSaveEvent}>
                  <Text style={styles.saveButtonText}>Save event</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.cancelButton} onPress={resetForm}>
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  container: { flex: 1 },
  content: { padding: Spacing.lg, paddingBottom: 40 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginBottom: Spacing.sm,
  },
  stepLabel: { fontSize: Font.sm, color: Colors.textMuted },
  badge: {
    backgroundColor: Colors.purpleLight,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  badgeText: { fontSize: Font.sm, fontWeight: '500', color: Colors.purpleDark },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: Colors.border,
    marginBottom: Spacing.md,
  },
  progressFill: { height: '100%', borderRadius: 2, backgroundColor: Colors.primary },
  title: {
    fontSize: Font.lg,
    fontWeight: '600',
    color: Colors.textDark,
    marginBottom: Spacing.xs,
  },
  subtitle: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginBottom: Spacing.md,
    lineHeight: 16,
  },
  calendarCard: {
    backgroundColor: Colors.surface,
    borderWidth: 0.5,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    marginBottom: Spacing.md,
  },
  weekRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  calendarViewport: {
    height: CALENDAR_VIEWPORT_HEIGHT + 26,
  },
  dayColumn: {
    width: 108,
  },
  dayHeader: {
    alignItems: 'center',
    marginBottom: 6,
  },
  dayHeaderText: {
    fontSize: Font.sm,
    color: Colors.textDark,
    fontWeight: '500',
  },
  timeline: {
    height: CALENDAR_HEIGHT,
    borderWidth: 0.5,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
    position: 'relative',
    overflow: 'hidden',
  },
  hourLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 0.5,
    borderTopColor: Colors.border,
  },
  hourLabel: {
    position: 'absolute',
    top: 2,
    left: 4,
    fontSize: Font.xs,
    color: Colors.textMuted,
  },
  eventBlock: {
    position: 'absolute',
    left: 4,
    right: 4,
    borderRadius: Radius.sm,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  eventBlockName: {
    fontSize: Font.sm,
    fontWeight: '600',
  },
  eventBlockTime: {
    fontSize: Font.xs,
    marginTop: 1,
  },
  eventList: { marginBottom: Spacing.md },
  eventListTitle: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginBottom: Spacing.xs,
    fontWeight: '500',
  },
  eventItem: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  eventHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eventName: { fontSize: Font.md, fontWeight: '500', color: Colors.textDark },
  deleteBtn: { fontSize: 18, color: Colors.textMuted, paddingHorizontal: 4 },
  eventDetail: { fontSize: Font.sm, color: Colors.textMuted, marginTop: 2 },
  stressChip: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.greyLight,
    borderRadius: Radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 4,
  },
  stressChipText: { fontSize: Font.sm, color: Colors.grey },
  emptyState: {
    marginBottom: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 0.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    padding: Spacing.md,
  },
  emptyStateText: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
  },
  formCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.24)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl,
  },
  modalSheet: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    backgroundColor: Colors.background,
    borderRadius: Radius.xl,
    paddingTop: Spacing.sm,
  },
  modalContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  formTitle: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },
  fieldLabel: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginBottom: 4,
    marginTop: Spacing.sm,
  },
  input: {
    backgroundColor: Colors.background,
    borderWidth: 0.5,
    borderColor: Colors.border,
    borderRadius: 5,
    padding: Spacing.sm,
    fontSize: Font.sm,
    color: Colors.textDark,
  },
  timeRow: { flexDirection: 'row', gap: Spacing.sm },
  timeField: { flex: 1 },
  dayRow: { flexDirection: 'row', gap: 4 },
  dayChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 5,
    borderWidth: 0.5,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  dayChipSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  dayChipText: { fontSize: Font.sm, color: Colors.textMuted },
  dayChipTextSelected: { color: '#fff', fontWeight: '500' },
  stressRow: { flexDirection: 'row', gap: 4 },
  stressBtn: {
    flex: 1,
    borderRadius: 5,
    padding: 6,
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  stressBtnActive: {
    backgroundColor: Colors.purpleLight,
    borderColor: Colors.primary,
  },
  stressBtnHigh: {
    backgroundColor: Colors.redLight,
    borderColor: '#F09595',
  },
  stressBtnText: { fontSize: Font.sm, color: Colors.textMuted },
  stressBtnTextActive: { color: Colors.purpleDark, fontWeight: '500' },
  stressBtnTextHigh: { color: Colors.redDark, fontWeight: '500' },
  divider: { height: 0.5, backgroundColor: Colors.border, marginVertical: Spacing.sm },
  saveButton: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    padding: 12,
    alignItems: 'center',
    marginTop: Spacing.md,
  },
  saveButtonText: { color: '#fff', fontSize: Font.sm, fontWeight: '500' },
  cancelButton: {
    padding: 10,
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  cancelButtonText: { color: Colors.textMuted, fontSize: Font.sm },
  addButton: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: 'dashed',
    borderRadius: Radius.md,
    padding: 14,
    alignItems: 'center',
  },
  addButtonText: { fontSize: Font.sm, color: Colors.textMuted },
  nextButton: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    padding: 14,
    alignItems: 'center',
  },
  nextButtonText: { color: '#fff', fontSize: Font.md, fontWeight: '500' },
});
