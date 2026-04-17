import { Habit } from '../types';

export const HABITS: Habit[] = [
  {
    id: 'box_breathing',
    name: 'Box breathing',
    emoji: '\u{1FAB7}',
    durationSec: 60,
    phases: [
      { label: 'Inhale', durationSec: 4 },
      { label: 'Hold', durationSec: 4 },
      { label: 'Exhale', durationSec: 4 },
      { label: 'Hold', durationSec: 4 },
    ],
  },
  {
    id: 'neck_stretch',
    name: 'Neck stretch',
    emoji: '\u{1F9D8}',
    durationSec: 45,
    phases: [
      { label: 'Left tilt', durationSec: 15 },
      { label: 'Right tilt', durationSec: 15 },
      { label: 'Forward stretch', durationSec: 15 },
    ],
  },
  {
    id: 'mindful_sip',
    name: 'Mindful sip',
    emoji: '\u{1F9CB}',
    durationSec: 15,
    phases: [
      { label: 'Sip slowly', durationSec: 15 },
    ],
  },
  {
    id: 'two_min_walk',
    name: '2-min walk',
    emoji: '\u{1F6B6}',
    durationSec: 120,
    phases: [
      { label: 'Walk mindfully', durationSec: 120 },
    ],
  },
  {
    id: 'eye_rest',
    name: 'Eye rest',
    emoji: '\u{1F441}\u{FE0F}',
    durationSec: 20,
    phases: [
      { label: 'Close & relax', durationSec: 20 },
    ],
  },
];

export function getHabitById(id: string): Habit | undefined {
  return HABITS.find((h) => h.id === id);
}
