import { Medicine } from '@/types';
import {
  formatScheduleSummary,
  formatTime12h,
  getDosesForDate,
  isMedicineDueOnDate,
  suggestDefaultTimes,
} from '@/utils/schedule';

function makeMedicine(overrides: Partial<Medicine> = {}): Medicine {
  return {
    id: 'med-1',
    name: 'Amoxicillin',
    dosage: 500,
    unit: 'mg',
    form: 'capsule',
    color: '#4F8CFF',
    icon: 'medkit',
    notes: '',
    schedule: {
      type: 'daily',
      daysOfWeek: [],
      intervalDays: 1,
      times: [
        { id: 'd1', time: '08:00' },
        { id: 'd2', time: '20:00' },
      ],
    },
    startDate: '2026-03-01',
    endDate: null,
    instructions: 'after food',
    stock: null,
    isActive: true,
    deletedAt: null,
    pendingDeleteUntil: null,
    createdAt: '2026-03-01T00:00:00.000Z',
    updatedAt: '2026-03-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('isMedicineDueOnDate', () => {
  it('returns false when medicine is paused or soft-deleted', () => {
    const paused = makeMedicine({ isActive: false });
    const deleted = makeMedicine({ deletedAt: '2026-03-05T00:00:00.000Z' });

    expect(isMedicineDueOnDate(paused, '2026-03-05')).toBe(false);
    expect(isMedicineDueOnDate(deleted, '2026-03-05')).toBe(false);
  });

  it('respects startDate and endDate boundaries', () => {
    const med = makeMedicine({ startDate: '2026-03-10', endDate: '2026-03-15' });

    expect(isMedicineDueOnDate(med, '2026-03-09')).toBe(false);
    expect(isMedicineDueOnDate(med, '2026-03-10')).toBe(true);
    expect(isMedicineDueOnDate(med, '2026-03-15')).toBe(true);
    expect(isMedicineDueOnDate(med, '2026-03-16')).toBe(false);
  });

  it('handles weekdays and weekly schedules', () => {
    // 2026-03-02 is Monday (1), 2026-03-04 is Wednesday (3), 2026-03-06 is Friday (5)
    const med = makeMedicine({
      startDate: '2026-03-01',
      schedule: {
        type: 'weekdays',
        daysOfWeek: [1, 3, 5],
        intervalDays: 1,
        times: [{ id: 'd1', time: '22:00' }],
      },
    });

    expect(isMedicineDueOnDate(med, '2026-03-01')).toBe(false); // Sun
    expect(isMedicineDueOnDate(med, '2026-03-02')).toBe(true); // Mon
    expect(isMedicineDueOnDate(med, '2026-03-03')).toBe(false); // Tue
    expect(isMedicineDueOnDate(med, '2026-03-04')).toBe(true); // Wed
    expect(isMedicineDueOnDate(med, '2026-03-06')).toBe(true); // Fri

    const weekly = makeMedicine({
      startDate: '2026-03-01',
      schedule: {
        type: 'weekly',
        daysOfWeek: [0],
        intervalDays: 1,
        times: [{ id: 'd1', time: '09:00' }],
      },
    });
    expect(isMedicineDueOnDate(weekly, '2026-03-01')).toBe(true);
    expect(isMedicineDueOnDate(weekly, '2026-03-08')).toBe(true);
    expect(isMedicineDueOnDate(weekly, '2026-03-09')).toBe(false);
  });

  it('handles everyNDays across DST transitions accurately', () => {
    // March 8, 2026 is US DST spring-forward day (23-hour day)
    const med = makeMedicine({
      startDate: '2026-03-06',
      schedule: {
        type: 'everyNDays',
        daysOfWeek: [],
        intervalDays: 3,
        times: [{ id: 'd1', time: '08:00' }],
      },
    });

    expect(isMedicineDueOnDate(med, '2026-03-06')).toBe(true); // day 0
    expect(isMedicineDueOnDate(med, '2026-03-07')).toBe(false); // day 1
    expect(isMedicineDueOnDate(med, '2026-03-08')).toBe(false); // day 2 (DST)
    expect(isMedicineDueOnDate(med, '2026-03-09')).toBe(true); // day 3
    expect(isMedicineDueOnDate(med, '2026-03-12')).toBe(true); // day 6
  });
});

describe('getDosesForDate', () => {
  it('returns empty array when medicine is not due', () => {
    const med = makeMedicine({ isActive: false });
    expect(getDosesForDate(med, '2026-03-05')).toEqual([]);
  });

  it('returns doses sorted chronologically with scheduledDate', () => {
    const med = makeMedicine({
      schedule: {
        type: 'daily',
        daysOfWeek: [],
        intervalDays: 1,
        times: [
          { id: 'evening', time: '21:00' },
          { id: 'morning', time: '07:30' },
          { id: 'noon', time: '13:00' },
        ],
      },
    });

    expect(getDosesForDate(med, '2026-03-05')).toEqual([
      { doseTimeId: 'morning', time: '07:30', scheduledDate: '2026-03-05' },
      { doseTimeId: 'noon', time: '13:00', scheduledDate: '2026-03-05' },
      { doseTimeId: 'evening', time: '21:00', scheduledDate: '2026-03-05' },
    ]);
  });
});

describe('formatScheduleSummary & helpers', () => {
  it('formats daily, weekdays, everyNDays, and weekly summaries', () => {
    expect(
      formatScheduleSummary({
        type: 'daily',
        daysOfWeek: [],
        intervalDays: 1,
        times: [
          { id: '1', time: '08:00' },
          { id: '2', time: '21:00' },
        ],
      })
    ).toBe('Daily at 8:00 AM, 9:00 PM');

    expect(
      formatScheduleSummary({
        type: 'weekdays',
        daysOfWeek: [5, 1, 3],
        intervalDays: 1,
        times: [{ id: '1', time: '22:00' }],
      })
    ).toBe('Mon, Wed, Fri at 10:00 PM');

    expect(
      formatScheduleSummary({
        type: 'everyNDays',
        daysOfWeek: [],
        intervalDays: 3,
        times: [{ id: '1', time: '08:00' }],
      })
    ).toBe('Every 3 days at 8:00 AM');

    expect(
      formatScheduleSummary({
        type: 'weekly',
        daysOfWeek: [0],
        intervalDays: 1,
        times: [{ id: '1', time: '09:30' }],
      })
    ).toBe('Weekly on Sun at 9:30 AM');
  });

  it('formats 24h time to 12h time', () => {
    expect(formatTime12h('00:05')).toBe('12:05 AM');
    expect(formatTime12h('12:00')).toBe('12:00 PM');
    expect(formatTime12h('20:15')).toBe('8:15 PM');
  });

  it('suggests default times and preserves existing values', () => {
    const two = suggestDefaultTimes(2);
    expect(two.map((t) => t.time)).toEqual(['08:00', '20:00']);

    const three = suggestDefaultTimes(3, [{ id: 'custom', time: '07:30' }]);
    expect(three).toEqual([
      { id: 'custom', time: '07:30' },
      { id: 'dose_2', time: '14:00' },
      { id: 'dose_3', time: '20:00' },
    ]);
  });
});
