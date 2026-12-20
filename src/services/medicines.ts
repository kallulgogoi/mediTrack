import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';

import { DoseLog, Medicine } from '@/types';

import { db, requireDb } from './firebase';
import { cancelMedicineReminders } from './notifications';

export const UNDO_WINDOW_SECONDS = 10;

export type MedicineInput = Omit<
  Medicine,
  'id' | 'deletedAt' | 'pendingDeleteUntil' | 'createdAt' | 'updatedAt'
>;

function parseFirestoreMillis(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

/**
 * Real-time listener for the user's non-deleted medicines.
 */
export function subscribeToMedicines(
  uid: string,
  onData: (medicines: Medicine[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const firestore = db ?? requireDb();
  const colRef = collection(firestore, 'users', uid, 'medicines');
  const q = query(colRef, orderBy('createdAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Medicine[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Omit<Medicine, 'id'>;
        if (data.deletedAt == null) {
          items.push({ ...data, id: docSnap.id });
        }
      });
      onData(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function createMedicine(uid: string, input: MedicineInput): Promise<Medicine> {
  const firestore = db ?? requireDb();
  const colRef = collection(firestore, 'users', uid, 'medicines');
  const newDocRef = doc(colRef);
  const nowIso = new Date().toISOString();

  const payload = {
    ...input,
    deletedAt: null,
    pendingDeleteUntil: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(newDocRef, payload);

  return {
    ...input,
    id: newDocRef.id,
    deletedAt: null,
    pendingDeleteUntil: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateMedicine(
  uid: string,
  medicineId: string,
  updates: Partial<MedicineInput>
): Promise<void> {
  const firestore = db ?? requireDb();
  const docRef = doc(firestore, 'users', uid, 'medicines', medicineId);
  await updateDoc(docRef, {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function softDeleteMedicine(
  uid: string,
  medicineId: string,
  undoWindowSeconds = UNDO_WINDOW_SECONDS
): Promise<void> {
  const firestore = db ?? requireDb();
  const docRef = doc(firestore, 'users', uid, 'medicines', medicineId);
  const now = new Date();
  const pendingUntil = new Date(now.getTime() + undoWindowSeconds * 1000);

  await updateDoc(docRef, {
    deletedAt: now.toISOString(),
    pendingDeleteUntil: pendingUntil.toISOString(),
    updatedAt: serverTimestamp(),
  });
}

export async function undoDeleteMedicine(uid: string, medicineId: string): Promise<void> {
  const firestore = db ?? requireDb();
  const docRef = doc(firestore, 'users', uid, 'medicines', medicineId);

  await updateDoc(docRef, {
    deletedAt: null,
    pendingDeleteUntil: null,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Permanently deletes the medicine document.
 * Note: Past doseLogs are intentionally preserved because they store
 * denormalized `medicineName` for accurate historical adherence statistics.
 */
export async function permanentlyDeleteMedicine(
  uid: string,
  medicineId: string
): Promise<void> {
  const firestore = db ?? requireDb();
  const docRef = doc(firestore, 'users', uid, 'medicines', medicineId);
  await deleteDoc(docRef);
  await cancelMedicineReminders(medicineId);
}

/**
 * Runs on app launch to permanently delete any medicines whose undo window
 * expired while the app was closed or killed.
 */
export async function cleanupExpiredPendingDeletes(uid: string): Promise<number> {
  const firestore = db ?? requireDb();
  const colRef = collection(firestore, 'users', uid, 'medicines');
  const snapshot = await getDocs(colRef);
  const nowMs = Date.now();
  let deletedCount = 0;

  const deletions: Promise<void>[] = [];
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    const pendingUntilMs = parseFirestoreMillis(data.pendingDeleteUntil);
    if (data.deletedAt != null && pendingUntilMs !== null && pendingUntilMs <= nowMs) {
      deletedCount += 1;
      deletions.push(permanentlyDeleteMedicine(uid, docSnap.id));
    }
  });

  await Promise.all(deletions);
  return deletedCount;
}

export async function getMedicineDoseLogs(
  uid: string,
  medicineId: string,
  maxItems = 30
): Promise<DoseLog[]> {
  const firestore = db ?? requireDb();
  const logsRef = collection(firestore, 'users', uid, 'doseLogs');
  const q = query(
    logsRef,
    where('medicineId', '==', medicineId),
    orderBy('scheduledDate', 'desc'),
    limit(maxItems)
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ ...(d.data() as Omit<DoseLog, 'id'>), id: d.id }));
}
