import {
  differenceInCalendarDays,
  format,
  getDay,
  isAfter,
  isBefore,
  isValid,
  parse,
  parseISO,
  startOfDay,
} from 'date-fns';

import { DoseTime, Medicine, MedicineSchedule } from '@/types';

export interface ScheduledDose {
  doseTimeId: string;
  time: string;
  scheduledDate: string;
}

const DAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/**
 * Normalizes a Date or "yyyy-MM-dd" / ISO string to local start-of-day.
 * Using parseISO + startOfDay avoids UTC-offset shifts across timezones and DST.
 */
export function normalizeToCalendarDay(date: Date | string): Date {
  if (typeof date === 'string') {
    const parsed = parseISO(date);
    if (isValid(parsed)) {
      return startOfDay(parsed);
    }
  }
  const d = typeof date === 'string' ? new Date(date) : date;
  return startOfDay(d);
}

/**
 * Returns true if the medicine is active, not soft-deleted, within [startDate, endDate],
 * and scheduled for the given calendar date.
 */
export function isMedicineDueOnDate(medicine: Medicine, date: Date | string): boolean {
  if (!medicine.isActive || medicine.deletedAt !== null) {
    return false;
  }

  const targetDay = normalizeToCalendarDay(date);
  const startDay = normalizeToCalendarDay(medicine.startDate);

  if (!isValid(targetDay) || !isValid(startDay)) {
    return false;
  }

  if (isBefore(targetDay, startDay)) {
    return false;
  }

  if (medicine.endDate) {
    const endDay = normalizeToCalendarDay(medicine.endDate);
    if (isValid(endDay) && isAfter(targetDay, endDay)) {
      return false;
    }
  }

  const { schedule } = medicine;

  switch (schedule.type) {
    case 'daily':
      return true;

    case 'weekdays':
    case 'weekly': {
      const dayOfWeek = getDay(targetDay);
      return schedule.daysOfWeek.includes(dayOfWeek);
    }

    case 'everyNDays': {
      const interval = Math.max(1, Math.floor(schedule.intervalDays || 1));
      const diff = differenceInCalendarDays(targetDay, startDay);
      return diff >= 0 && diff % interval === 0;
    }

    default:
      return false;
  }
}

/**
 * Returns the sorted list of scheduled doses for a medicine on a given date.
 */
export function getDosesForDate(medicine: Medicine, date: Date | string): ScheduledDose[] {
  if (!isMedicineDueOnDate(medicine, date)) {
    return [];
  }

  const targetDay = normalizeToCalendarDay(date);
  const scheduledDate = format(targetDay, 'yyyy-MM-dd');

  return [...medicine.schedule.times]
    .sort((a, b) => a.time.localeCompare(b.time))
    .map((doseTime) => ({
      doseTimeId: doseTime.id,
      time: doseTime.time,
      scheduledDate,
    }));
}

/**
 * Formats "HH:mm" into "h:mm a" (e.g. "08:00" -> "8:00 AM").
 */
export function formatTime12h(time24: string): string {
  const parsed = parse(time24, 'HH:mm', new Date());
  if (!isValid(parsed)) {
    return time24;
  }
  return format(parsed, 'h:mm a');
}

/**
 * Formats a MedicineSchedule into a human-readable summary, e.g.:
 * - "Daily at 8:00 AM, 9:00 PM"
 * - "Mon, Wed, Fri at 10:00 PM"
 * - "Every 3 days at 8:00 AM"
 */
export function formatScheduleSummary(schedule: MedicineSchedule): string {
  const sortedTimes = [...schedule.times]
    .sort((a, b) => a.time.localeCompare(b.time))
    .map((t) => formatTime12h(t.time));

  const timesText = sortedTimes.length > 0 ? sortedTimes.join(', ') : 'No times set';

  switch (schedule.type) {
    case 'daily':
      return `Daily at ${timesText}`;

    case 'everyNDays': {
      const interval = Math.max(1, Math.floor(schedule.intervalDays || 1));
      if (interval === 1) {
        return `Daily at ${timesText}`;
      }
      return `Every ${interval} days at ${timesText}`;
    }

    case 'weekdays':
    case 'weekly': {
      const uniqueSorted = Array.from(new Set(schedule.daysOfWeek)).sort((a, b) => a - b);
      if (uniqueSorted.length === 7) {
        return `Daily at ${timesText}`;
      }
      if (uniqueSorted.length === 0) {
        return `No days selected at ${timesText}`;
      }
      const daysLabel = uniqueSorted.map((d) => DAY_SHORT_NAMES[d] ?? '').filter(Boolean).join(', ');
      if (schedule.type === 'weekly' && uniqueSorted.length === 1) {
        return `Weekly on ${daysLabel} at ${timesText}`;
      }
      return `${daysLabel} at ${timesText}`;
    }

    default:
      return timesText;
  }
}

const PRESET_TIMES: Record<number, string[]> = {
  1: ['08:00'],
  2: ['08:00', '20:00'],
  3: ['08:00', '14:00', '20:00'],
  4: ['08:00', '12:00', '17:00', '21:00'],
};

/**
 * Generates sensible default DoseTime entries for a given daily dose count (1..8),
 * preserving existing times when possible.
 */
export function suggestDefaultTimes(count: number, existing: DoseTime[] = []): DoseTime[] {
  const clamped = Math.max(1, Math.min(8, Math.floor(count)));
  const preset = PRESET_TIMES[clamped];

  const timesList: string[] = preset
    ? preset
    : Array.from({ length: clamped }, (_, idx) => {
        const startMin = 7 * 60;
        const endMin = 22 * 60;
        const step = (endMin - startMin) / (clamped - 1);
        const totalMin = Math.round((startMin + idx * step) / 15) * 15;
        const h = String(Math.floor(totalMin / 60)).padStart(2, '0');
        const m = String(totalMin % 60).padStart(2, '0');
        return `${h}:${m}`;
      });

  return timesList.map((defaultTime, index) => ({
    id: existing[index]?.id ?? `dose_${index + 1}`,
    time: existing[index]?.time ?? defaultTime,
  }));
}
