import { addDays, format, startOfDay } from 'date-fns';

import { Medicine } from '@/types';
import { getDosesForDate } from '@/utils/schedule';

export interface RefillEstimate {
  daysLeft: number | null;
  runOutDate: string | null;
  isLow: boolean;
}

/**
 * Estimates when a medicine's remaining stock will run out based on its schedule.
 */
export function estimateRefillDate(
  medicine: Medicine,
  now = new Date()
): RefillEstimate {
  if (!medicine.stock) {
    return { daysLeft: null, runOutDate: null, isLow: false };
  }

  const { remaining, refillThreshold } = medicine.stock;
  const isLow = remaining <= refillThreshold;

  if (remaining <= 0) {
    return {
      daysLeft: 0,
      runOutDate: format(startOfDay(now), 'yyyy-MM-dd'),
      isLow: true,
    };
  }

  if (!medicine.isActive || medicine.schedule.times.length === 0) {
    return { daysLeft: null, runOutDate: null, isLow };
  }

  let stockLeft = remaining;
  const startDay = startOfDay(now);

  // Walk forward up to 365 days to find the exact run-out date
  for (let offset = 0; offset < 365; offset += 1) {
    const day = addDays(startDay, offset);
    const doses = getDosesForDate(medicine, day);
    if (doses.length === 0) continue;

    stockLeft -= doses.length;
    if (stockLeft <= 0) {
      return {
        daysLeft: offset,
        runOutDate: format(day, 'yyyy-MM-dd'),
        isLow,
      };
    }
  }

  return { daysLeft: 365, runOutDate: null, isLow };
}
