import { DosageUnit, MedicineForm, MedicineInstructions, ScheduleType } from '@/types';

export const DOSAGE_UNITS: { label: string; value: DosageUnit }[] = [
  { label: 'mg', value: 'mg' },
  { label: 'ml', value: 'ml' },
  { label: 'Tablet', value: 'tablet' },
  { label: 'Capsule', value: 'capsule' },
  { label: 'Drop', value: 'drop' },
  { label: 'Puff', value: 'puff' },
  { label: 'Other', value: 'other' },
];

export const MEDICINE_FORMS: { label: string; value: MedicineForm; icon: string }[] = [
  { label: 'Tablet', value: 'tablet', icon: 'ellipse' },
  { label: 'Capsule', value: 'capsule', icon: 'medkit' },
  { label: 'Liquid', value: 'liquid', icon: 'water' },
  { label: 'Drops', value: 'drops', icon: 'eyedrop' },
  { label: 'Inhaler', value: 'inhaler', icon: 'fitness' },
  { label: 'Injection', value: 'injection', icon: 'bandage' },
  { label: 'Cream', value: 'cream', icon: 'flask' },
  { label: 'Other', value: 'other', icon: 'medical' },
];

export const MEDICINE_INSTRUCTIONS: { label: string; value: MedicineInstructions }[] = [
  { label: 'Anytime', value: 'anytime' },
  { label: 'Before food', value: 'before food' },
  { label: 'With food', value: 'with food' },
  { label: 'After food', value: 'after food' },
];

export const SCHEDULE_TYPES: { label: string; value: ScheduleType }[] = [
  { label: 'Every day', value: 'daily' },
  { label: 'Specific weekdays', value: 'weekdays' },
  { label: 'Every N days', value: 'everyNDays' },
  { label: 'Weekly', value: 'weekly' },
];

export const MEDICINE_COLORS = [
  '#4F8CFF',
  '#22C55E',
  '#F59E0B',
  '#EF4444',
  '#A855F7',
  '#06B6D4',
  '#EC4899',
  '#84CC16',
] as const;

export const DEFAULT_USER_SETTINGS = {
  reminderLeadMinutes: 10,
  missedAlertAfterMinutes: 30,
  snoozeMinutes: 10,
  soundEnabled: true,
} as const;
