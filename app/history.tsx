import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Colors, Spacing, Radius, Font } from '../src/constants/theme';
import { getNudgeLog, exportLogAsJSON } from '../src/storage/logStore';
import { getHabitById } from '../src/constants/habits';
import { NudgeEvent } from '../src/types';

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// Build a date key like "2026-04-16" from a Date
function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function HistoryLogScreen() {
  const [log, setLog] = useState<NudgeEvent[]>([]);
  const [viewDate, setViewDate] = useState(new Date()); // controls which month is shown
  const [selectedDate, setSelectedDate] = useState<string>(dateKey(new Date()));

  useFocusEffect(
    useCallback(() => {
      loadLog();
    }, []),
  );

  const loadLog = async () => {
    const entries = await getNudgeLog();
    setLog(entries);
  };

  // Group events by date key
  const eventsByDate = useMemo(() => {
    const map: Record<string, NudgeEvent[]> = {};
    for (const entry of log) {
      const key = dateKey(new Date(entry.timestamp));
      if (!map[key]) map[key] = [];
      map[key].push(entry);
    }
    // Sort each day's events reverse-chronologically
    for (const key of Object.keys(map)) {
      map[key].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      );
    }
    return map;
  }, [log]);

  // Stats
  const total = log.length;
  const completed = log.filter((e) => e.outcome === 'completed').length;
  const skipped = log.filter(
    (e) => e.outcome === 'skipped' || e.outcome === 'stopped_early',
  ).length;

  // Calendar grid for the current viewDate month
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayKey = dateKey(new Date());

  const calendarWeeks: (number | null)[][] = [];
  let week: (number | null)[] = new Array(firstDay).fill(null);
  for (let d = 1; d <= daysInMonth; d++) {
    week.push(d);
    if (week.length === 7) {
      calendarWeeks.push(week);
      week = [];
    }
  }
  if (week.length > 0) {
    while (week.length < 7) week.push(null);
    calendarWeeks.push(week);
  }

  const goToPrevMonth = () => {
    setViewDate(new Date(year, month - 1, 1));
  };
  const goToNextMonth = () => {
    setViewDate(new Date(year, month + 1, 1));
  };

  const makeDateKey = (day: number): string => {
    const m = String(month + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    return `${year}-${m}-${d}`;
  };

  // Events for the selected day
  const selectedEvents = eventsByDate[selectedDate] ?? [];

  // Helpers
  const handleExport = async () => {
    const json = await exportLogAsJSON();
    Alert.alert(
      'Export Ready',
      `${total} events exported as JSON.\n\nIn production, this would POST to the research server.`,
      [{ text: 'OK' }],
    );
    console.log('CMHT Export:', json);
  };

  const formatTime = (iso: string): string => {
    const d = new Date(iso);
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  };

  const formatContext = (event: NudgeEvent): string => {
    const parts: string[] = [];
    const loc = event.location.replace('_', ' ');
    parts.push(loc.charAt(0).toUpperCase() + loc.slice(1));

    if (event.app_id !== 'none') {
      const h = Math.floor(event.app_open_min / 60);
      const m = event.app_open_min % 60;
      const dur = h > 0 ? `${h}h${m > 0 ? m + 'm' : ''}` : `${m}m`;
      parts.push(`${event.app_id.replace('_', ' ')} ${dur}`);
    } else if (event.stationary_min > 0) {
      parts.push(`still ${event.stationary_min}m`);
    }

    if (event.next_event_min > 0 && event.next_event_min <= 60) {
      parts.push(`meeting ${event.next_event_min}m`);
    }

    return parts.join(' · ');
  };

  // Format selected date for the detail header
  const selectedDateObj = new Date(selectedDate + 'T12:00:00');
  const selectedLabel = selectedDate === todayKey
    ? 'Today'
    : selectedDateObj.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });

  return (
    <SafeAreaView style={st.safe}>
      <ScrollView style={st.container} contentContainerStyle={st.content}>
        <Text style={st.title}>Nudge History</Text>

        {/* Stats chips */}
        <View style={st.chipRow}>
          <View style={[st.chip, { backgroundColor: Colors.tealLight }]}>
            <Text style={[st.chipText, { color: Colors.tealDark }]}>
              {total} sent
            </Text>
          </View>
          <View style={[st.chip, { backgroundColor: Colors.purpleLight }]}>
            <Text style={[st.chipText, { color: Colors.purpleDark }]}>
              {completed} done
            </Text>
          </View>
          <View style={[st.chip, { backgroundColor: Colors.greyLight }]}>
            <Text style={[st.chipText, { color: Colors.grey }]}>
              {skipped} skipped
            </Text>
          </View>
        </View>

        {/* ── Calendar ── */}
        <View style={st.calendarCard}>
          {/* Month navigation */}
          <View style={st.monthNav}>
            <TouchableOpacity onPress={goToPrevMonth} hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}>
              <Text style={st.monthArrow}>{'<'}</Text>
            </TouchableOpacity>
            <Text style={st.monthLabel}>
              {MONTH_NAMES[month]} {year}
            </Text>
            <TouchableOpacity onPress={goToNextMonth} hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}>
              <Text style={st.monthArrow}>{'>'}</Text>
            </TouchableOpacity>
          </View>

          {/* Weekday headers */}
          <View style={st.weekRow}>
            {WEEKDAY_HEADERS.map((d) => (
              <View key={d} style={st.dayCell}>
                <Text style={st.weekdayText}>{d}</Text>
              </View>
            ))}
          </View>

          {/* Day grid */}
          {calendarWeeks.map((wk, wi) => (
            <View key={wi} style={st.weekRow}>
              {wk.map((day, di) => {
                if (day === null) {
                  return <View key={di} style={st.dayCell} />;
                }

                const key = makeDateKey(day);
                const isSelected = key === selectedDate;
                const isToday = key === todayKey;
                const dayEvents = eventsByDate[key];
                const hasCompleted = dayEvents?.some((e) => e.outcome === 'completed');
                const hasSkipped = dayEvents?.some(
                  (e) => e.outcome === 'skipped' || e.outcome === 'stopped_early',
                );

                return (
                  <TouchableOpacity
                    key={di}
                    style={[
                      st.dayCell,
                      isSelected && st.dayCellSelected,
                      isToday && !isSelected && st.dayCellToday,
                    ]}
                    onPress={() => setSelectedDate(key)}
                    activeOpacity={0.6}
                  >
                    <Text
                      style={[
                        st.dayText,
                        isSelected && st.dayTextSelected,
                        isToday && !isSelected && st.dayTextToday,
                      ]}
                    >
                      {day}
                    </Text>
                    {/* Event indicator dots */}
                    {dayEvents && (
                      <View style={st.dotRow}>
                        {hasCompleted && <View style={st.dotCompleted} />}
                        {hasSkipped && <View style={st.dotSkipped} />}
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>

        {/* ── Selected day detail ── */}
        <View style={st.dayDetailHeader}>
          <Text style={st.dayDetailTitle}>{selectedLabel}</Text>
          <Text style={st.dayDetailCount}>
            {selectedEvents.length} nudge{selectedEvents.length !== 1 ? 's' : ''}
          </Text>
        </View>

        {selectedEvents.length === 0 ? (
          <View style={st.emptyState}>
            <Text style={st.emptyText}>No nudges on this day</Text>
          </View>
        ) : (
          selectedEvents.map((entry) => {
            const habit = getHabitById(entry.habit_suggested);
            const isDone = entry.outcome === 'completed';
            return (
              <View key={entry.nudge_id} style={st.logRow}>
                <View style={st.logInfo}>
                  <Text style={st.logHabit}>
                    {habit?.emoji} {habit?.name}
                  </Text>
                  <Text style={st.logContext}>{formatContext(entry)}</Text>
                  <Text style={st.logTime}>{formatTime(entry.timestamp)}</Text>
                </View>
                <View
                  style={[
                    st.outcomeBadge,
                    isDone ? st.outcomeDone : st.outcomeSkip,
                  ]}
                >
                  <Text
                    style={[
                      st.outcomeText,
                      isDone ? st.outcomeTextDone : st.outcomeTextSkip,
                    ]}
                  >
                    {isDone ? 'Done' : 'Skip'}
                  </Text>
                </View>
              </View>
            );
          })
        )}

        <View style={st.divider} />

        {/* Export */}
        <TouchableOpacity style={st.exportButton} onPress={handleExport}>
          <Text style={st.exportButtonText}>Export JSON</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingVertical: Spacing.lg, paddingBottom: 40 },
  title: {
    fontSize: Font.lg,
    fontWeight: '600',
    color: Colors.textDark,
    marginBottom: Spacing.sm,
  },
  chipRow: { flexDirection: 'row', gap: 4, marginBottom: Spacing.md },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  chipText: { fontSize: Font.sm, fontWeight: '500' },

  // Calendar card
  calendarCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 0.5,
    borderColor: Colors.border,
    padding: Spacing.sm,
    marginBottom: Spacing.md,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: Spacing.sm,
  },
  monthArrow: {
    fontSize: Font.base,
    fontWeight: '600',
    color: Colors.primary,
    paddingHorizontal: 6,
  },
  monthLabel: {
    fontSize: Font.base,
    fontWeight: '600',
    color: Colors.textDark,
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekdayText: {
    fontSize: Font.xs,
    fontWeight: '500',
    color: Colors.textMuted,
    textAlign: 'center',
  },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    minHeight: 38,
    borderRadius: Radius.sm,
  },
  dayCellSelected: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
  },
  dayCellToday: {
    backgroundColor: Colors.purpleLight,
    borderRadius: Radius.sm,
  },
  dayText: {
    fontSize: Font.sm,
    color: Colors.textDark,
  },
  dayTextSelected: {
    color: '#fff',
    fontWeight: '600',
  },
  dayTextToday: {
    color: Colors.primary,
    fontWeight: '600',
  },
  dotRow: {
    flexDirection: 'row',
    gap: 2,
    marginTop: 2,
  },
  dotCompleted: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.teal,
  },
  dotSkipped: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
  },

  // Day detail
  dayDetailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  dayDetailTitle: {
    fontSize: Font.md,
    fontWeight: '600',
    color: Colors.textDark,
  },
  dayDetailCount: {
    fontSize: Font.sm,
    color: Colors.textMuted,
  },

  // Event rows
  emptyState: { padding: Spacing.lg, alignItems: 'center' },
  emptyText: { fontSize: Font.sm, color: Colors.textMuted },
  logRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 0.5,
    borderBottomColor: Colors.border,
    gap: 6,
  },
  logInfo: { flex: 1 },
  logHabit: { fontSize: Font.sm, fontWeight: '500', color: Colors.textDark },
  logContext: { fontSize: Font.sm, color: Colors.textMuted, lineHeight: 16 },
  logTime: { fontSize: Font.sm, color: Colors.textMuted },
  outcomeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.md,
  },
  outcomeDone: { backgroundColor: Colors.tealLight },
  outcomeSkip: { backgroundColor: Colors.greyLight },
  outcomeText: { fontSize: Font.sm, fontWeight: '500' },
  outcomeTextDone: { color: Colors.tealDark },
  outcomeTextSkip: { color: Colors.grey },

  // Footer
  divider: { height: 0.5, backgroundColor: Colors.border, marginVertical: Spacing.md },
  exportButton: {
    backgroundColor: Colors.teal,
    borderRadius: Radius.sm,
    padding: 12,
    alignItems: 'center',
  },
  exportButtonText: { color: '#fff', fontSize: Font.sm, fontWeight: '500' },
});
