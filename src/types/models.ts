import { Timestamp } from 'firebase/firestore';

export type FirestoreDate = Timestamp | Date | string;

export interface UserSettings {
  displayName: string;
  timezone: string;
  reminderLeadMinutes: number;
  missedAlertAfterMinutes: number;
  missedRepeatCount?: number;
  snoozeMinutes: number;
  soundEnabled: boolean;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  undoWindowSeconds?: 5 | 10 | 15;
  timeFormat?: '12h' | '24h';
  weekStartsOn?: 0 | 1;
  appLockEnabled?: boolean;
  weeklySummaryEnabled?: boolean;
  createdAt: FirestoreDate;
}

export type UserProfile = UserSettings & {
  uid: string;
  email: string | null;
  isAnonymous: boolean;
};

export type DosageUnit =
  | 'mg'
  | 'ml'
  | 'tablet'
  | 'capsule'
  | 'drop'
  | 'puff'
  | 'other';

export type MedicineForm =
  | 'tablet'
  | 'capsule'
  | 'liquid'
  | 'drops'
  | 'inhaler'
  | 'injection'
  | 'cream'
  | 'other';

export type ScheduleType = 'daily' | 'weekdays' | 'everyNDays' | 'weekly';

export interface DoseTime {
  id: string;
  /** 24-hour format "HH:mm" */
  time: string;
}

export interface MedicineSchedule {
  type: ScheduleType;
  /** 0 (Sunday) through 6 (Saturday), used for weekdays/weekly */
  daysOfWeek: number[];
  /** Interval in days, used for everyNDays */
  intervalDays: number;
  /** Multiple doses per day, each with a preferred time */
  times: DoseTime[];
}

export type MedicineInstructions =
  | 'before food'
  | 'after food'
  | 'with food'
  | 'anytime';

export interface MedicineStock {
  remaining: number;
  refillThreshold: number;
}

export interface MedicinePrescription {
  doctorName?: string;
  pharmacy?: string;
  expiryDate?: string | null;
}

export interface Medicine {
  id: string;
  name: string;
  dosage: number;
  unit: DosageUnit;
  form: MedicineForm;
  color: string;
  icon: string;
  notes: string;
  interactionNotes?: string | null;
  schedule: MedicineSchedule;
  /** ISO date string "yyyy-MM-dd" */
  startDate: string;
  /** Optional ISO date string "yyyy-MM-dd" */
  endDate?: string | null;
  instructions: MedicineInstructions;
  stock?: MedicineStock | null;
  prescription?: MedicinePrescription | null;
  isActive: boolean;
  deletedAt: FirestoreDate | null;
  pendingDeleteUntil: FirestoreDate | null;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type DoseStatus = 'taken' | 'skipped' | 'missed';

export interface DoseLog {
  id: string;
  medicineId: string;
  /** Denormalized for fast timeline & stats rendering */
  medicineName: string;
  /** "yyyy-MM-dd" */
  scheduledDate: string;
  /** "HH:mm" */
  scheduledTime: string;
  doseTimeId: string;
  status: DoseStatus;
  takenAt: FirestoreDate | null;
  delayMinutes: number | null;
  skipReason: string | null;
  note: string | null;
  createdAt: FirestoreDate;
}

/**
 * Deterministic log ID so a specific scheduled dose can never be logged twice.
 */
export function buildDoseLogId(
  medicineId: string,
  scheduledDate: string,
  doseTimeId: string
): string {
  return `${medicineId}_${scheduledDate}_${doseTimeId}`;
}
