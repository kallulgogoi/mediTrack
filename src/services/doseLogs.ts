import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';

import {
  buildDoseLogId,
  DoseLog,
  Medicine,
} from '@/types';

import {
  computeDelayMinutes,
  getBackfillMissedDoses,
} from './doseEngine';
import { db, requireDb } from './firebase';

export const SKIP_REASONS = [
  'Forgot',
  'Side effects',
  'Out of stock',
  'Doctor advised',
  'Other',
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];

export function subscribeToDoseLogsRange(
  uid: string,
  startDate: string,
  endDate: string,
  onData: (logs: DoseLog[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const firestore = db ?? requireDb();
  const colRef = collection(firestore, 'users', uid, 'doseLogs');
  const q = query(
    colRef,
    where('scheduledDate', '>=', startDate),
    where('scheduledDate', '<=', endDate),
    orderBy('scheduledDate', 'asc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: DoseLog[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<DoseLog, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export interface MarkTakenOptions {
  takenAt?: Date;
  note?: string | null;
}

export async function markDoseTaken(
  uid: string,
  medicine: Medicine,
  scheduledDate: string,
  scheduledTime: string,
  doseTimeId: string,
  options: MarkTakenOptions = {}
): Promise<{ logId: string; lowStockWarning: boolean; remainingStock: number | null }> {
  const firestore = db ?? requireDb();
  const logId = buildDoseLogId(medicine.id, scheduledDate, doseTimeId);
  const logRef = doc(firestore, 'users', uid, 'doseLogs', logId);
  const medRef = doc(firestore, 'users', uid, 'medicines', medicine.id);

  const actualTakenAt = options.takenAt ?? new Date();
  const delayMinutes = computeDelayMinutes(scheduledDate, scheduledTime, actualTakenAt);

  let lowStockWarning = false;
  let remainingStock: number | null = null;

  await runTransaction(firestore, async (tx) => {
    const existingLogSnap = await tx.get(logRef);
    const wasAlreadyTaken =
      existingLogSnap.exists() && existingLogSnap.data()?.status === 'taken';

    const medSnap = await tx.get(medRef);

    tx.set(logRef, {
      medicineId: medicine.id,
      medicineName: medicine.name,
      scheduledDate,
      scheduledTime,
      doseTimeId,
      status: 'taken',
      takenAt: options.takenAt ? Timestamp.fromDate(options.takenAt) : serverTimestamp(),
      delayMinutes,
      skipReason: null,
      note: options.note ?? (existingLogSnap.data()?.note ?? null),
      createdAt: existingLogSnap.exists()
        ? existingLogSnap.data()?.createdAt ?? serverTimestamp()
        : serverTimestamp(),
    });

    if (!wasAlreadyTaken && medSnap.exists()) {
      const medData = medSnap.data() as Medicine;
      if (medData.stock) {
        const nextRemaining = Math.max(0, medData.stock.remaining - 1);
        remainingStock = nextRemaining;
        lowStockWarning = nextRemaining <= medData.stock.refillThreshold;
        tx.update(medRef, {
          'stock.remaining': nextRemaining,
          updatedAt: serverTimestamp(),
        });
      }
    }
  });

  return { logId, lowStockWarning, remainingStock };
}

export async function markDoseSkipped(
  uid: string,
  medicine: Medicine,
  scheduledDate: string,
  scheduledTime: string,
  doseTimeId: string,
  skipReason?: string | null,
  note?: string | null
): Promise<string> {
  const firestore = db ?? requireDb();
  const logId = buildDoseLogId(medicine.id, scheduledDate, doseTimeId);
  const logRef = doc(firestore, 'users', uid, 'doseLogs', logId);

  await setDoc(logRef, {
    medicineId: medicine.id,
    medicineName: medicine.name,
    scheduledDate,
    scheduledTime,
    doseTimeId,
    status: 'skipped',
    takenAt: null,
    delayMinutes: null,
    skipReason: skipReason ?? null,
    note: note ?? null,
    createdAt: serverTimestamp(),
  });

  return logId;
}

export async function undoDoseLog(
  uid: string,
  log: DoseLog,
  medicine?: Medicine
): Promise<void> {
  const firestore = db ?? requireDb();
  const logRef = doc(firestore, 'users', uid, 'doseLogs', log.id);

  await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(logRef);
    if (!snap.exists()) return;

    const wasTaken = snap.data()?.status === 'taken';
    let medSnap = null;
    if (wasTaken && medicine?.stock) {
      const medRef = doc(firestore, 'users', uid, 'medicines', medicine.id);
      medSnap = await tx.get(medRef);
    }

    tx.delete(logRef);

    if (wasTaken && medSnap?.exists()) {
      const medData = medSnap.data() as Medicine;
      if (medData.stock) {
        tx.update(medSnap.ref, {
          'stock.remaining': medData.stock.remaining + 1,
          updatedAt: serverTimestamp(),
        });
      }
    }
  });
}

export async function updateDoseLogNote(
  uid: string,
  medicine: Medicine,
  scheduledDate: string,
  scheduledTime: string,
  doseTimeId: string,
  existingLog: DoseLog | null,
  note: string
): Promise<void> {
  const firestore = db ?? requireDb();
  const logId = buildDoseLogId(medicine.id, scheduledDate, doseTimeId);
  const logRef = doc(firestore, 'users', uid, 'doseLogs', logId);

  if (existingLog) {
    await updateDoc(logRef, { note: note.trim() || null });
  } else {
    // If no log exists yet, we don't fabricate a taken/skipped status; only update if logged.
    const snap = await getDoc(logRef);
    if (snap.exists()) {
      await updateDoc(logRef, { note: note.trim() || null });
    }
  }
}

export async function backfillMissedDoses(
  uid: string,
  medicines: Medicine[],
  existingLogs: DoseLog[],
  missedAfterMinutes = 60
): Promise<number> {
  const firestore = db ?? requireDb();
  const missing = getBackfillMissedDoses({
    medicines,
    existingLogs,
    missedAfterMinutes,
  });

  if (missing.length === 0) return 0;

  let created = 0;
  for (const entry of missing) {
    const logRef = doc(firestore, 'users', uid, 'doseLogs', entry.id);
    try {
      await runTransaction(firestore, async (tx) => {
        const snap = await tx.get(logRef);
        // Never overwrite taken, skipped, or already-missed logs
        if (snap.exists()) return;
        tx.set(logRef, {
          ...entry,
          createdAt: serverTimestamp(),
        });
        created += 1;
      });
    } catch (err) {
      console.warn('Failed to backfill missed dose', entry.id, err);
    }
  }

  return created;
}

export async function deleteDoseLogById(uid: string, logId: string): Promise<void> {
  const firestore = db ?? requireDb();
  await deleteDoc(doc(firestore, 'users', uid, 'doseLogs', logId));
}

export async function getDoseLogsInRange(
  uid: string,
  startDate: string,
  endDate: string
): Promise<DoseLog[]> {
  const firestore = db ?? requireDb();
  const colRef = collection(firestore, 'users', uid, 'doseLogs');
  const q = query(
    colRef,
    where('scheduledDate', '>=', startDate),
    where('scheduledDate', '<=', endDate),
    orderBy('scheduledDate', 'asc')
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({
    ...(d.data() as Omit<DoseLog, 'id'>),
    id: d.id,
  }));
}
