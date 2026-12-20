import {
  cancelDoseNotifications,
  MAX_IOS_NOTIFICATIONS,
  syncAllNotifications,
} from '@/services/notifications';
import { Medicine } from '@/types';

const mockStorage = new Map<string, string>();
const mockScheduleNotificationAsync = jest.fn();
const mockCancelScheduledNotificationAsync = jest.fn();
const mockCancelAllScheduledNotificationsAsync = jest.fn();
const mockGetPermissionsAsync = jest.fn();
const mockSetNotificationChannelAsync = jest.fn();
const mockSetNotificationCategoryAsync = jest.fn();

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((key: string) => Promise.resolve(mockStorage.get(key) ?? null)),
  setItem: jest.fn((key: string, val: string) => {
    mockStorage.set(key, val);
    return Promise.resolve();
  }),
}));

jest.mock('@/services/firebase', () => ({
  db: null,
  auth: null,
}));

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: (...args: unknown[]) => mockGetPermissionsAsync(...args),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  setNotificationChannelAsync: (...args: unknown[]) => mockSetNotificationChannelAsync(...args),
  setNotificationCategoryAsync: (...args: unknown[]) => mockSetNotificationCategoryAsync(...args),
  scheduleNotificationAsync: (...args: unknown[]) => mockScheduleNotificationAsync(...args),
  cancelScheduledNotificationAsync: (...args: unknown[]) =>
    mockCancelScheduledNotificationAsync(...args),
  cancelAllScheduledNotificationsAsync: (...args: unknown[]) =>
    mockCancelAllScheduledNotificationsAsync(...args),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
}));

function makeMedicine(overrides: Partial<Medicine> = {}): Medicine {
  return {
    id: 'med-1',
    name: 'Aspirin',
    dosage: 100,
    unit: 'mg',
    form: 'tablet',
    color: '#4F8CFF',
    icon: 'medkit',
    notes: '',
    schedule: {
      type: 'daily',
      daysOfWeek: [],
      intervalDays: 1,
      times: [{ id: 'd1', time: '22:00' }],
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

describe('notifications scheduling & cancellation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStorage.clear();
    mockGetPermissionsAsync.mockResolvedValue({ status: 'granted' });
    let counter = 0;
    mockScheduleNotificationAsync.mockImplementation(async () => {
      counter += 1;
      return `notif-${counter}`;
    });
    mockCancelScheduledNotificationAsync.mockResolvedValue(undefined);
    mockCancelAllScheduledNotificationsAsync.mockResolvedValue(undefined);
  });

  it('schedules lead, on-time, and 2 missed alerts for each unlogged dose', async () => {
    const med = makeMedicine();
    const now = new Date(2026, 2, 5, 10, 0); // 10:00 AM before 22:00

    const count = await syncAllNotifications({
      uid: 'u1',
      medicines: [med],
      logs: [],
      settings: {
        reminderLeadMinutes: 10,
        missedAlertAfterMinutes: 30,
      },
      now,
      windowDays: 1,
    });

    // 1 lead + 1 on-time + 2 missed alerts = 4
    expect(count).toBe(4);
    expect(mockCancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(mockScheduleNotificationAsync).toHaveBeenCalledTimes(4);

    // Cancelling that dose should cancel all 4 notification IDs
    await cancelDoseNotifications('med-1_2026-03-05_d1');
    expect(mockCancelScheduledNotificationAsync).toHaveBeenCalledTimes(4);
  });

  it('skips paused, soft-deleted, and already logged doses', async () => {
    const paused = makeMedicine({ id: 'm-paused', isActive: false });
    const deleted = makeMedicine({ id: 'm-del', deletedAt: '2026-03-05T00:00:00.000Z' });
    const active = makeMedicine({ id: 'm-active' });

    const count = await syncAllNotifications({
      uid: 'u1',
      medicines: [paused, deleted, active],
      logs: [
        {
          id: 'm-active_2026-03-05_d1',
          medicineId: 'm-active',
          medicineName: 'Aspirin',
          scheduledDate: '2026-03-05',
          scheduledTime: '22:00',
          doseTimeId: 'd1',
          status: 'taken',
          takenAt: '2026-03-05T22:00:00.000Z',
          delayMinutes: 0,
          skipReason: null,
          note: null,
          createdAt: '2026-03-05T22:00:00.000Z',
        },
      ],
      settings: { reminderLeadMinutes: 0, missedAlertAfterMinutes: 30 },
      now: new Date(2026, 2, 5, 10, 0),
      windowDays: 1,
    });

    expect(count).toBe(0);
    expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('respects MAX_IOS_NOTIFICATIONS rolling cap', async () => {
    const manyTimes = Array.from({ length: 8 }, (_, idx) => ({
      id: `t${idx}`,
      time: `${String(8 + idx).padStart(2, '0')}:00`,
    }));
    const med1 = makeMedicine({
      id: 'm1',
      schedule: { type: 'daily', daysOfWeek: [], intervalDays: 1, times: manyTimes },
    });
    const med2 = makeMedicine({
      id: 'm2',
      schedule: { type: 'daily', daysOfWeek: [], intervalDays: 1, times: manyTimes },
    });

    const count = await syncAllNotifications({
      uid: 'u1',
      medicines: [med1, med2],
      logs: [],
      settings: { reminderLeadMinutes: 10, missedAlertAfterMinutes: 30 },
      now: new Date(2026, 2, 5, 6, 0),
      windowDays: 7,
    });

    expect(count).toBe(MAX_IOS_NOTIFICATIONS);
  });
});
