import { useCallback, useEffect, useMemo, useRef } from 'react';
import { addDays, format, isAfter, isSameDay, startOfDay, subDays } from 'date-fns';
import * as Haptics from 'expo-haptics';

import {
  computeDelayMinutes,
  computeDoseStatus,
  DoseItem,
  getTimeOfDayBucket,
  TimeOfDayBucket,
} from '@/services/doseEngine';
import {
  backfillMissedDoses,
  markDoseSkipped,
  markDoseTaken,
  subscribeToDoseLogsRange,
  undoDoseLog,
  updateDoseLogNote,
} from '@/services/doseLogs';
import { isFirebaseConfigured } from '@/services/firebase';
import {
  cancelDoseNotifications,
  getNotificationPermissionStatus,
  syncAllNotifications,
} from '@/services/notifications';
import { useAuthStore } from '@/store/useAuthStore';
import { useDoseLogsStore } from '@/store/useDoseLogsStore';
import { useMedicinesStore } from '@/store/useMedicinesStore';
import { buildDoseLogId, DoseLog } from '@/types';
import { getDosesForDate } from '@/utils/schedule';

const BUCKET_ORDER: TimeOfDayBucket[] = ['Morning', 'Afternoon', 'Evening', 'Night'];

export function useDoseLogsListener() {
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const medicines = useMedicinesStore((s) => s.medicines);
  const medicinesInitialized = useMedicinesStore((s) => s.initialized);
  const logs = useDoseLogsStore((s) => s.logs);
  const logsInitialized = useDoseLogsStore((s) => s.initialized);
  const setLogs = useDoseLogsStore((s) => s.setLogs);
  const setLoading = useDoseLogsStore((s) => s.setLoading);
  const setError = useDoseLogsStore((s) => s.setError);
  const setPermissionStatus = useDoseLogsStore((s) => s.setPermissionStatus);
  const reset = useDoseLogsStore((s) => s.reset);

  const hasBackfilledRef = useRef(false);

  useEffect(() => {
    getNotificationPermissionStatus()
      .then(setPermissionStatus)
      .catch(() => {});
  }, [setPermissionStatus]);

  useEffect(() => {
    if (!isFirebaseConfigured || !user?.uid) {
      reset();
      hasBackfilledRef.current = false;
      return;
    }

    setLoading(true);
    const now = new Date();
    const startStr = format(subDays(now, 14), 'yyyy-MM-dd');
    const endStr = format(addDays(now, 7), 'yyyy-MM-dd');

    const unsubscribe = subscribeToDoseLogsRange(
      user.uid,
      startStr,
      endStr,
      (items) => setLogs(items),
      (err) => setError(err.message)
    );

    return () => {
      unsubscribe();
    };
  }, [reset, setError, setLoading, setLogs, user?.uid]);

  // Backfill missed doses once medicines & logs are loaded
  useEffect(() => {
    if (!user?.uid || !medicinesInitialized || !logsInitialized || hasBackfilledRef.current) {
      return;
    }
    hasBackfilledRef.current = true;
    backfillMissedDoses(
      user.uid,
      medicines,
      logs,
      profile?.missedAlertAfterMinutes ?? 60
    ).catch((err) => console.warn('Missed dose backfill failed:', err));
  }, [logs, logsInitialized, medicines, medicinesInitialized, profile?.missedAlertAfterMinutes, user?.uid]);

  // Sync notifications whenever medicines, logs, or settings change
  useEffect(() => {
    if (!user?.uid || !medicinesInitialized || !logsInitialized) return;
    syncAllNotifications({
      uid: user.uid,
      medicines,
      logs,
      settings: profile ?? undefined,
    }).catch((err) => console.warn('Notification sync failed:', err));
  }, [logs, logsInitialized, medicines, medicinesInitialized, profile, user?.uid]);
}

export function useTodayDoses(selectedDate: Date) {
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const medicines = useMedicinesStore((s) => s.medicines);
  const logs = useDoseLogsStore((s) => s.logs);
  const loading = useDoseLogsStore((s) => s.loading);
  const initialized = useDoseLogsStore((s) => s.initialized);
  const upsertOptimistic = useDoseLogsStore((s) => s.upsertOptimistic);
  const removeOptimistic = useDoseLogsStore((s) => s.removeOptimistic);

  const today = startOfDay(new Date());
  const targetDay = startOfDay(selectedDate);
  const dateStr = format(targetDay, 'yyyy-MM-dd');
  const isFutureDate = isAfter(targetDay, today);
  const isToday = isSameDay(targetDay, today);

  const leadMinutes = profile?.reminderLeadMinutes ?? 15;
  const missedAfterMinutes = profile?.missedAlertAfterMinutes ?? 60;

  const logsById = useMemo(() => {
    const map = new Map<string, DoseLog>();
    for (const log of logs) {
      map.set(log.id, log);
    }
    return map;
  }, [logs]);

  const doses = useMemo<DoseItem[]>(() => {
    const now = new Date();
    const list: DoseItem[] = [];

    for (const medicine of medicines) {
      const scheduled = getDosesForDate(medicine, targetDay);
      for (const s of scheduled) {
        const id = buildDoseLogId(medicine.id, dateStr, s.doseTimeId);
        const log = logsById.get(id) ?? null;
        const status = computeDoseStatus({
          scheduledDate: dateStr,
          scheduledTime: s.time,
          log,
          now,
          leadMinutes,
          missedAfterMinutes,
        });

        list.push({
          id,
          medicine,
          doseTimeId: s.doseTimeId,
          scheduledDate: dateStr,
          scheduledTime: s.time,
          bucket: getTimeOfDayBucket(s.time),
          status,
          log,
        });
      }
    }

    return list.sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
  }, [dateStr, leadMinutes, logsById, medicines, missedAfterMinutes, targetDay]);

  const groups = useMemo(() => {
    return BUCKET_ORDER.map((bucket) => ({
      title: bucket,
      items: doses.filter((d) => d.bucket === bucket),
    })).filter((g) => g.items.length > 0);
  }, [doses]);

  const totalCount = doses.length;
  const takenCount = useMemo(
    () => doses.filter((d) => d.status === 'taken').length,
    [doses]
  );
  const dueDoses = useMemo(
    () => doses.filter((d) => d.status === 'due'),
    [doses]
  );

  // Compute current consecutive-day streak over the last 14 days
  const streak = useMemo(() => {
    let count = 0;
    for (let offset = 0; offset < 14; offset += 1) {
      const day = subDays(today, offset);
      const dayStr = format(day, 'yyyy-MM-dd');
      let dayScheduled = 0;
      let dayTaken = 0;

      for (const med of medicines) {
        const scheduled = getDosesForDate(med, day);
        for (const s of scheduled) {
          dayScheduled += 1;
          const id = buildDoseLogId(med.id, dayStr, s.doseTimeId);
          if (logsById.get(id)?.status === 'taken') {
            dayTaken += 1;
          }
        }
      }

      if (dayScheduled === 0) continue;
      if (dayTaken === dayScheduled) {
        count += 1;
      } else if (offset === 0) {
        // Today may still be in progress; check yesterday
        continue;
      } else {
        break;
      }
    }
    return count;
  }, [logsById, medicines, today]);

  const markTaken = useCallback(
    async (dose: DoseItem, takenAt?: Date) => {
      if (!user?.uid) return null;
      const actualTime = takenAt ?? new Date();
      const delayMinutes = computeDelayMinutes(
        dose.scheduledDate,
        dose.scheduledTime,
        actualTime
      );

      const optimistic: DoseLog = {
        id: dose.id,
        medicineId: dose.medicine.id,
        medicineName: dose.medicine.name,
        scheduledDate: dose.scheduledDate,
        scheduledTime: dose.scheduledTime,
        doseTimeId: dose.doseTimeId,
        status: 'taken',
        takenAt: actualTime.toISOString(),
        delayMinutes,
        skipReason: null,
        note: dose.log?.note ?? null,
        createdAt: dose.log?.createdAt ?? actualTime.toISOString(),
      };

      upsertOptimistic(optimistic);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      try {
        const result = await markDoseTaken(
          user.uid,
          dose.medicine,
          dose.scheduledDate,
          dose.scheduledTime,
          dose.doseTimeId,
          { takenAt }
        );
        await cancelDoseNotifications(dose.id);
        return result;
      } catch (err) {
        if (dose.log) {
          upsertOptimistic(dose.log);
        } else {
          removeOptimistic(dose.id);
        }
        throw err;
      }
    },
    [removeOptimistic, upsertOptimistic, user]
  );

  const markAllDueTaken = useCallback(async () => {
    await Promise.all(dueDoses.map((d) => markTaken(d)));
  }, [dueDoses, markTaken]);

  const markSkipped = useCallback(
    async (dose: DoseItem, skipReason?: string | null, note?: string | null) => {
      if (!user?.uid) return;
      const optimistic: DoseLog = {
        id: dose.id,
        medicineId: dose.medicine.id,
        medicineName: dose.medicine.name,
        scheduledDate: dose.scheduledDate,
        scheduledTime: dose.scheduledTime,
        doseTimeId: dose.doseTimeId,
        status: 'skipped',
        takenAt: null,
        delayMinutes: null,
        skipReason: skipReason ?? null,
        note: note ?? dose.log?.note ?? null,
        createdAt: new Date().toISOString(),
      };

      upsertOptimistic(optimistic);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

      try {
        await markDoseSkipped(
          user.uid,
          dose.medicine,
          dose.scheduledDate,
          dose.scheduledTime,
          dose.doseTimeId,
          skipReason,
          note
        );
        await cancelDoseNotifications(dose.id);
      } catch (err) {
        if (dose.log) {
          upsertOptimistic(dose.log);
        } else {
          removeOptimistic(dose.id);
        }
        throw err;
      }
    },
    [removeOptimistic, upsertOptimistic, user]
  );

  const undoLog = useCallback(
    async (dose: DoseItem) => {
      if (!user?.uid || !dose.log) return;
      const prevLog = dose.log;
      removeOptimistic(dose.id);

      try {
        await undoDoseLog(user.uid, prevLog, dose.medicine);
        await syncAllNotifications({
          uid: user.uid,
          medicines,
          logs: logs.filter((l) => l.id !== dose.id),
          settings: profile ?? undefined,
        });
      } catch (err) {
        upsertOptimistic(prevLog);
        throw err;
      }
    },
    [logs, medicines, profile, removeOptimistic, upsertOptimistic, user]
  );

  const saveNote = useCallback(
    async (dose: DoseItem, note: string) => {
      if (!user?.uid || !dose.log) return;
      const prevLog = dose.log;
      upsertOptimistic({ ...prevLog, note: note.trim() || null });
      try {
        await updateDoseLogNote(
          user.uid,
          dose.medicine,
          dose.scheduledDate,
          dose.scheduledTime,
          dose.doseTimeId,
          prevLog,
          note
        );
      } catch (err) {
        upsertOptimistic(prevLog);
        throw err;
      }
    },
    [upsertOptimistic, user]
  );

  return {
    doses,
    groups,
    totalCount,
    takenCount,
    dueDoses,
    streak,
    isFutureDate,
    isToday,
    loading,
    initialized,
    markTaken,
    markAllDueTaken,
    markSkipped,
    undoLog,
    saveNote,
  };
}
