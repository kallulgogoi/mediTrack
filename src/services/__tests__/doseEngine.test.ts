import {
  computeDelayMinutes,
  computeDoseStatus,
  formatDelayLabel,
  getBackfillMissedDoses,
  getTimeOfDayBucket,
} from '@/services/doseEngine';
import { DoseLog, Medicine } from '@/types';

function makeMedicine(overrides: Partial<Medicine> = {}): Medicine {
  return {
    id: 'med-1',
    name: 'Metformin',
    dosage: 500,
    unit: 'mg',
    form: 'tablet',
    color: '#4F8CFF',
    icon: 'medkit',
    notes: '',
    schedule: {
      type: 'daily',
      daysOfWeek: [],
      intervalDays: 1,
      times: [
        { id: 'morning', time: '08:00' },
        { id: 'evening', time: '20:00' },
      ],
    },
    startDate: '2026-03-01',
    endDate: null,
    instructions: 'with food',
    stock: null,
    isActive: true,
    deletedAt: null,
    pendingDeleteUntil: null,
    createdAt: '2026-03-01T00:00:00.000Z',
    updatedAt: '2026-03-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeLog(overrides: Partial<DoseLog> = {}): DoseLog {
  return {
    id: 'med-1_2026-03-05_morning',
    medicineId: 'med-1',
    medicineName: 'Metformin',
    scheduledDate: '2026-03-05',
    scheduledTime: '08:00',
    doseTimeId: 'morning',
    status: 'taken',
    takenAt: '2026-03-05T08:05:00.000Z',
    delayMinutes: 5,
    skipReason: null,
    note: null,
    createdAt: '2026-03-05T08:05:00.000Z',
    ...overrides,
  };
}

describe('computeDelayMinutes & formatDelayLabel', () => {
  it('computes negative delay when taken early, 0 on time, positive when late', () => {
    expect(
      computeDelayMinutes('2026-03-05', '08:00', new Date(2026, 2, 5, 7, 48))
    ).toBe(-12);
    expect(
      computeDelayMinutes('2026-03-05', '08:00', new Date(2026, 2, 5, 8, 0))
    ).toBe(0);
    expect(
      computeDelayMinutes('2026-03-05', '08:00', new Date(2026, 2, 5, 8, 17))
    ).toBe(17);
  });

  it('formats delay labels cleanly', () => {
    expect(formatDelayLabel(0)).toBe('on time');
    expect(formatDelayLabel(12)).toBe('12 min late');
    expect(formatDelayLabel(-5)).toBe('5 min early');
  });
});

describe('getTimeOfDayBucket', () => {
  it('maps 24h times to Morning, Afternoon, Evening, and Night', () => {
    expect(getTimeOfDayBucket('07:30')).toBe('Morning');
    expect(getTimeOfDayBucket('13:00')).toBe('Afternoon');
    expect(getTimeOfDayBucket('19:15')).toBe('Evening');
    expect(getTimeOfDayBucket('22:00')).toBe('Night');
    expect(getTimeOfDayBucket('02:00')).toBe('Night');
  });
});

describe('computeDoseStatus', () => {
  it('returns existing log status when present', () => {
    const takenLog = makeLog({ status: 'taken' });
    const skippedLog = makeLog({ status: 'skipped' });

    expect(
      computeDoseStatus({
        scheduledDate: '2026-03-05',
        scheduledTime: '08:00',
        log: takenLog,
        now: new Date(2026, 2, 5, 10, 0),
      })
    ).toBe('taken');

    expect(
      computeDoseStatus({
        scheduledDate: '2026-03-05',
        scheduledTime: '08:00',
        log: skippedLog,
        now: new Date(2026, 2, 5, 10, 0),
      })
    ).toBe('skipped');
  });

  it('computes upcoming, due, and missed based on lead & grace windows', () => {
    // 07:00 is >15m before 08:00 -> upcoming
    expect(
      computeDoseStatus({
        scheduledDate: '2026-03-05',
        scheduledTime: '08:00',
        log: null,
        now: new Date(2026, 2, 5, 7, 0),
        leadMinutes: 15,
        missedAfterMinutes: 60,
      })
    ).toBe('upcoming');

    // 07:50 is within 15m lead window -> due
    expect(
      computeDoseStatus({
        scheduledDate: '2026-03-05',
        scheduledTime: '08:00',
        log: null,
        now: new Date(2026, 2, 5, 7, 50),
        leadMinutes: 15,
        missedAfterMinutes: 60,
      })
    ).toBe('due');

    // 08:30 is within 60m grace period -> due
    expect(
      computeDoseStatus({
        scheduledDate: '2026-03-05',
        scheduledTime: '08:00',
        log: null,
        now: new Date(2026, 2, 5, 8, 30),
        leadMinutes: 15,
        missedAfterMinutes: 60,
      })
    ).toBe('due');

    // 09:05 is past 60m grace period -> missed
    expect(
      computeDoseStatus({
        scheduledDate: '2026-03-05',
        scheduledTime: '08:00',
        log: null,
        now: new Date(2026, 2, 5, 9, 5),
        leadMinutes: 15,
        missedAfterMinutes: 60,
      })
    ).toBe('missed');
  });
});

describe('getBackfillMissedDoses', () => {
  it('generates missed logs only for unlogged expired doses within active range', () => {
    const med = makeMedicine({
      startDate: '2026-03-03',
      endDate: '2026-03-05',
    });

    const existingLogs: DoseLog[] = [
      makeLog({
        id: 'med-1_2026-03-04_morning',
        scheduledDate: '2026-03-04',
        doseTimeId: 'morning',
        status: 'taken',
      }),
      makeLog({
        id: 'med-1_2026-03-04_evening',
        scheduledDate: '2026-03-04',
        doseTimeId: 'evening',
        status: 'skipped',
      }),
    ];

    // Now is March 5 at 10:00 AM -> March 5 morning (08:00) is missed (>60m), March 5 evening (20:00) is not yet missed
    const now = new Date(2026, 2, 5, 10, 0);
    const missing = getBackfillMissedDoses({
      medicines: [med],
      existingLogs,
      now,
      missedAfterMinutes: 60,
      maxLookbackDays: 7,
    });

    const ids = missing.map((m) => m.id).sort();
    expect(ids).toEqual([
      'med-1_2026-03-03_evening',
      'med-1_2026-03-03_morning',
      'med-1_2026-03-05_morning',
    ]);
    expect(missing.every((m) => m.status === 'missed')).toBe(true);
  });
});
