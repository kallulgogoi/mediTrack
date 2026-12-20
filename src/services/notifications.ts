import AsyncStorage from '@react-native-async-storage/async-storage';
import { addDays, addMinutes, format, isAfter, subMinutes } from 'date-fns';
import * as Notifications from 'expo-notifications';
import { doc, getDoc } from 'firebase/firestore';
import { Platform } from 'react-native';

import { buildDoseLogId, DoseLog, Medicine, UserSettings } from '@/types';
import { formatTime12h, getDosesForDate } from '@/utils/schedule';

import { parseScheduledDateTime } from './doseEngine';
import { markDoseTaken } from './doseLogs';
import { db } from './firebase';

export const NOTIFICATION_CHANNEL_ID = 'medicine-reminders';
export const NOTIFICATION_CATEGORY_ID = 'DOSE_REMINDER';
export const ACTION_TAKEN = 'ACTION_TAKEN';
export const ACTION_SNOOZE = 'ACTION_SNOOZE';
export const MAX_IOS_NOTIFICATIONS = 60; // Keep safely under iOS's 64-notification limit
const STORAGE_KEY = '@meditrack/scheduled_notifications';

export type DoseNotificationMap = Record<string, string[]>;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function getNotificationPermissionStatus(): Promise<
  'granted' | 'denied' | 'undetermined'
> {
  if (Platform.OS === 'web') return 'granted';
  const { status } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

export async function configureNotificationCategoriesAndChannels(): Promise<void> {
  if (Platform.OS === 'web') return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
      name: 'Medicine reminders',
      importance: 4, // AndroidImportance.HIGH
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#4F8CFF',
      sound: 'default',
    });
  }

  await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORY_ID, [
    {
      identifier: ACTION_TAKEN,
      buttonTitle: 'Taken',
      options: { opensAppToForeground: false },
    },
    {
      identifier: ACTION_SNOOZE,
      buttonTitle: 'Snooze',
      options: { opensAppToForeground: false },
    },
  ]);
}

export async function requestNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus === 'granted') {
    await configureNotificationCategoriesAndChannels();
  }

  return finalStatus === 'granted';
}

async function readNotificationMap(): Promise<DoseNotificationMap> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as DoseNotificationMap) : {};
  } catch {
    return {};
  }
}

async function writeNotificationMap(map: DoseNotificationMap): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn('Failed to persist notification map:', err);
  }
}

export async function cancelAllScheduledNotifications(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  await writeNotificationMap({});
}

export async function cancelDoseNotifications(doseKey: string): Promise<void> {
  if (Platform.OS === 'web') return;

  const map = await readNotificationMap();
  const ids = map[doseKey] ?? [];

  await Promise.all(
    ids.map((id) =>
      Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
    )
  );

  if (ids.length > 0) {
    delete map[doseKey];
    await writeNotificationMap(map);
  }
}

export async function cancelMedicineReminders(medicineId: string): Promise<void> {
  if (Platform.OS === 'web') return;

  const map = await readNotificationMap();
  const prefix = `${medicineId}_`;
  const matchingKeys = Object.keys(map).filter((k) => k.startsWith(prefix));

  for (const key of matchingKeys) {
    const ids = map[key] ?? [];
    await Promise.all(
      ids.map((id) =>
        Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
      )
    );
    delete map[key];
  }

  await writeNotificationMap(map);
}

export interface SyncNotificationsParams {
  uid: string;
  medicines: Medicine[];
  logs: DoseLog[];
  settings?: Partial<Pick<UserSettings, 'reminderLeadMinutes' | 'missedAlertAfterMinutes' | 'snoozeMinutes' | 'soundEnabled'>>;
  now?: Date;
  windowDays?: number;
}

/**
 * Idempotently cancels all pending local notifications and schedules the next
 * ~7 days of 3-tier reminders (lead reminder, on-time reminder, 2x missed alerts)
 * while staying within iOS's 64-notification limit.
 */
export async function syncAllNotifications({
  uid,
  medicines,
  logs,
  settings,
  now = new Date(),
  windowDays = 7,
}: SyncNotificationsParams): Promise<number> {
  if (Platform.OS === 'web') return 0;

  const permissionStatus = await getNotificationPermissionStatus();
  if (permissionStatus !== 'granted') return 0;

  await configureNotificationCategoriesAndChannels();
  await cancelAllScheduledNotifications();

  const leadMinutes = Math.max(0, settings?.reminderLeadMinutes ?? 0);
  const missedAfterMinutes = Math.max(1, settings?.missedAlertAfterMinutes ?? 30);
  const snoozeMinutes = Math.max(1, settings?.snoozeMinutes ?? 10);
  const soundEnabled = settings?.soundEnabled ?? true;

  const loggedIds = new Set(logs.map((l) => l.id));
  const nextMap: DoseNotificationMap = {};
  let scheduledCount = 0;

  for (let dayOffset = 0; dayOffset < windowDays; dayOffset += 1) {
    if (scheduledCount >= MAX_IOS_NOTIFICATIONS) break;
    const targetDay = addDays(now, dayOffset);
    const dateStr = format(targetDay, 'yyyy-MM-dd');

    for (const medicine of medicines) {
      if (scheduledCount >= MAX_IOS_NOTIFICATIONS) break;
      if (!medicine.isActive || medicine.deletedAt !== null) continue;

      const doses = getDosesForDate(medicine, targetDay);
      for (const dose of doses) {
        if (scheduledCount >= MAX_IOS_NOTIFICATIONS) break;

        const doseKey = buildDoseLogId(medicine.id, dateStr, dose.doseTimeId);
        if (loggedIds.has(doseKey)) continue;

        const scheduledDt = parseScheduledDateTime(dateStr, dose.time);
        const timeLabel = formatTime12h(dose.time);
        const sharedData = {
          uid,
          medicineId: medicine.id,
          medicineName: medicine.name,
          doseTimeId: dose.doseTimeId,
          scheduledDate: dateStr,
          scheduledTime: dose.time,
          doseKey,
          snoozeMinutes,
        };

        const triggers: { date: Date; title: string; body: string }[] = [];

        if (leadMinutes > 0) {
          const leadDt = subMinutes(scheduledDt, leadMinutes);
          if (isAfter(leadDt, now)) {
            triggers.push({
              date: leadDt,
              title: `Upcoming: ${medicine.name}`,
              body: `Scheduled in ${leadMinutes} min (${timeLabel}) · ${medicine.dosage} ${medicine.unit}`,
            });
          }
        }

        if (isAfter(scheduledDt, now)) {
          triggers.push({
            date: scheduledDt,
            title: `Time to take ${medicine.name}`,
            body: `${medicine.dosage} ${medicine.unit} (${medicine.instructions})`,
          });
        }

        const missed1 = addMinutes(scheduledDt, missedAfterMinutes);
        if (isAfter(missed1, now)) {
          triggers.push({
            date: missed1,
            title: `Missed dose reminder: ${medicine.name}`,
            body: `You haven't marked ${medicine.name} (scheduled ${timeLabel}) yet.`,
          });
        }

        const missed2 = addMinutes(scheduledDt, missedAfterMinutes * 2);
        if (isAfter(missed2, now)) {
          triggers.push({
            date: missed2,
            title: `Still unmarked: ${medicine.name}`,
            body: `You haven't marked ${medicine.name} (scheduled ${timeLabel}) yet.`,
          });
        }

        const createdIds: string[] = [];
        for (const item of triggers) {
          if (scheduledCount >= MAX_IOS_NOTIFICATIONS) break;
          try {
            const id = await Notifications.scheduleNotificationAsync({
              content: {
                title: item.title,
                body: item.body,
                sound: soundEnabled,
                categoryIdentifier: NOTIFICATION_CATEGORY_ID,
                data: sharedData,
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: item.date,
                channelId: Platform.OS === 'android' ? NOTIFICATION_CHANNEL_ID : undefined,
              },
            });
            createdIds.push(id);
            scheduledCount += 1;
          } catch (err) {
            console.warn('Failed to schedule dose notification:', err);
          }
        }

        if (createdIds.length > 0) {
          nextMap[doseKey] = createdIds;
        }
      }
    }
  }

  await writeNotificationMap(nextMap);
  return scheduledCount;
}

/**
 * Legacy single-medicine helper retained for Part 2 hooks.
 * Schedules today's remaining doses if called directly outside syncAllNotifications.
 */
export async function scheduleMedicineReminders(
  medicine: Medicine,
  leadMinutes = 0
): Promise<void> {
  if (Platform.OS === 'web') return;
  await cancelMedicineReminders(medicine.id);
  if (!medicine.isActive || medicine.deletedAt !== null) return;

  await syncAllNotifications({
    uid: 'local',
    medicines: [medicine],
    logs: [],
    settings: { reminderLeadMinutes: leadMinutes },
  });
}

export interface NotificationResponseCallbacks {
  onNavigateToDose?: (scheduledDate: string, doseKey: string) => void;
}

export async function handleNotificationResponse(
  response: Notifications.NotificationResponse,
  callbacks?: NotificationResponseCallbacks
): Promise<void> {
  const data = response.notification.request.content.data as
    | {
        uid?: string;
        medicineId?: string;
        medicineName?: string;
        doseTimeId?: string;
        scheduledDate?: string;
        scheduledTime?: string;
        doseKey?: string;
        snoozeMinutes?: number;
      }
    | undefined;

  if (!data?.medicineId || !data.scheduledDate || !data.scheduledTime || !data.doseTimeId) {
    return;
  }

  const doseKey =
    data.doseKey ?? buildDoseLogId(data.medicineId, data.scheduledDate, data.doseTimeId);

  if (response.actionIdentifier === ACTION_TAKEN) {
    await cancelDoseNotifications(doseKey);
    if (data.uid && db) {
      try {
        const medSnap = await getDoc(doc(db, 'users', data.uid, 'medicines', data.medicineId));
        if (medSnap.exists()) {
          const medicine = { ...(medSnap.data() as Omit<Medicine, 'id'>), id: medSnap.id };
          await markDoseTaken(
            data.uid,
            medicine,
            data.scheduledDate,
            data.scheduledTime,
            data.doseTimeId
          );
        }
      } catch (err) {
        console.warn('Failed to mark dose taken from notification action:', err);
      }
    }
    return;
  }

  if (response.actionIdentifier === ACTION_SNOOZE) {
    const snoozeMins = data.snoozeMinutes ?? 10;
    const snoozeDate = addMinutes(new Date(), snoozeMins);
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: `Snoozed reminder: ${data.medicineName ?? 'Medicine'}`,
          body: `Scheduled for ${formatTime12h(data.scheduledTime)}`,
          sound: true,
          categoryIdentifier: NOTIFICATION_CATEGORY_ID,
          data,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: snoozeDate,
          channelId: Platform.OS === 'android' ? NOTIFICATION_CHANNEL_ID : undefined,
        },
      });
      const map = await readNotificationMap();
      map[doseKey] = [...(map[doseKey] ?? []), id];
      await writeNotificationMap(map);
    } catch (err) {
      console.warn('Failed to schedule snooze notification:', err);
    }
    return;
  }

  if (response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
    callbacks?.onNavigateToDose?.(data.scheduledDate, doseKey);
  }
}
