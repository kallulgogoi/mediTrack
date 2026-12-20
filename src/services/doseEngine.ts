import {
  addMinutes,
  differenceInMinutes,
  format,
  isAfter,
  isBefore,
  isValid,
  parse,
  parseISO,
  startOfDay,
  subDays,
  subMinutes,
} from 'date-fns';

import {
  buildDoseLogId,
  DoseLog,
  Medicine,
} from '@/types';
import { getDosesForDate, normalizeToCalendarDay } from '@/utils/schedule';

export type ComputedDoseStatus = 'upcoming' | 'due' | 'taken' | 'skipped' | 'missed';
export type TimeOfDayBucket = 'Morning' | 'Afternoon' | 'Evening' | 'Night';

export interface DoseItem {
  id: string; // deterministic logId: `${medicineId}_${scheduledDate}_${doseTimeId}`
  medicine: Medicine;
  doseTimeId: string;
  scheduledDate: string; // "yyyy-MM-dd"
  scheduledTime: string; // "HH:mm"
  bucket: TimeOfDayBucket;
  status: ComputedDoseStatus;
  log: DoseLog | null;
}

export function parseScheduledDateTime(scheduledDate: string, scheduledTime: string): Date {
  return parse(`${scheduledDate} ${scheduledTime}`, 'yyyy-MM-dd HH:mm', new Date());
}

/**
 * Signed difference in minutes between actual takenAt and scheduled time.
 * Negative = early, 0 = on time, Positive = late.
 */
export function computeDelayMinutes(
  scheduledDate: string,
  scheduledTime: string,
  takenAt: Date
): number {
  const scheduledDt = parseScheduledDateTime(scheduledDate, scheduledTime);
  if (!isValid(scheduledDt)) return 0;
  return differenceInMinutes(takenAt, scheduledDt);
}

export function formatDelayLabel(delayMinutes: number | null | undefined): string {
  if (delayMinutes == null || delayMinutes === 0) return 'on time';
  if (delayMinutes > 0) return `${delayMinutes} min late`;
  return `${Math.abs(delayMinutes)} min early`;
}

export function getTimeOfDayBucket(time24: string): TimeOfDayBucket {
  const [hourStr] = time24.split(':');
  const hour = Number(hourStr);
  if (Number.isNaN(hour)) return 'Morning';
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 21) return 'Evening';
  return 'Night';
}

export interface ComputeStatusParams {
  scheduledDate: string;
  scheduledTime: string;
  log: DoseLog | null;
  now?: Date;
  leadMinutes?: number;
  missedAfterMinutes?: number;
}

export function computeDoseStatus({
  scheduledDate,
  scheduledTime,
  log,
  now = new Date(),
  leadMinutes = 15,
  missedAfterMinutes = 60,
}: ComputeStatusParams): ComputedDoseStatus {
  if (log) {
    return log.status;
  }

  const todayStr = format(now, 'yyyy-MM-dd');
  if (scheduledDate > todayStr) {
    return 'upcoming';
  }

  const scheduledDt = parseScheduledDateTime(scheduledDate, scheduledTime);
  if (!isValid(scheduledDt)) {
    return 'upcoming';
  }

  const missedCutoff = addMinutes(scheduledDt, Math.max(1, missedAfterMinutes));
  if (isAfter(now, missedCutoff)) {
    return 'missed';
  }

  const dueWindowStart = subMinutes(scheduledDt, Math.max(15, leadMinutes));
  if (!isBefore(now, dueWindowStart)) {
    return 'due';
  }

  return 'upcoming';
}

export interface BackfillInput {
  medicines: Medicine[];
  existingLogs: DoseLog[];
  now?: Date;
  missedAfterMinutes?: number;
  maxLookbackDays?: number;
}

/**
 * Pure computation of missed dose logs to backfill for past/expired doses
 * that have no existing log. Never overwrites taken/skipped/missed logs.
 */
export function getBackfillMissedDoses({
  medicines,
  existingLogs,
  now = new Date(),
  missedAfterMinutes = 60,
  maxLookbackDays = 14,
}: BackfillInput): Omit<DoseLog, 'createdAt'>[] {
  const existingIds = new Set(existingLogs.map((l) => l.id));
  const todayStart = startOfDay(now);
  const results: Omit<DoseLog, 'createdAt'>[] = [];

  for (let dayOffset = 0; dayOffset <= maxLookbackDays; dayOffset += 1) {
    const targetDay = subDays(todayStart, dayOffset);
    const dateStr = format(targetDay, 'yyyy-MM-dd');

    for (const medicine of medicines) {
      if (!medicine.isActive || medicine.deletedAt !== null) continue;

      const startDay = normalizeToCalendarDay(medicine.startDate);
      if (isBefore(targetDay, startDay)) continue;

      if (medicine.endDate) {
        const endDay = normalizeToCalendarDay(medicine.endDate);
        if (isAfter(targetDay, endDay)) continue;
      }

      const doses = getDosesForDate(medicine, targetDay);
      for (const dose of doses) {
        const logId = buildDoseLogId(medicine.id, dateStr, dose.doseTimeId);
        if (existingIds.has(logId)) continue;

        const scheduledDt = parseScheduledDateTime(dateStr, dose.time);
        const missedCutoff = addMinutes(scheduledDt, Math.max(1, missedAfterMinutes));
        if (isAfter(now, missedCutoff)) {
          existingIds.add(logId);
          results.push({
            id: logId,
            medicineId: medicine.id,
            medicineName: medicine.name,
            scheduledDate: dateStr,
            scheduledTime: dose.time,
            doseTimeId: dose.doseTimeId,
            status: 'missed',
            takenAt: null,
            delayMinutes: null,
            skipReason: null,
            note: null,
          });
        }
      }
    }
  }

  return results;
}

export function extractDateFromLog(log: DoseLog): Date | null {
  if (!log.takenAt) return null;
  if (log.takenAt instanceof Date) return log.takenAt;
  if (typeof log.takenAt === 'string') {
    const d = parseISO(log.takenAt);
    return isValid(d) ? d : null;
  }
  if (typeof log.takenAt === 'object' && 'toDate' in log.takenAt) {
    return log.takenAt.toDate();
  }
  return null;
}
