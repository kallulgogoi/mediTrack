import { Medicine } from '@/types';

export const DEFAULT_UNDO_WINDOW_SECONDS = 10;

export interface PendingDeleteItem {
  medicine: Medicine;
  expiresAt: number;
}

export interface UndoDeleteDeps {
  undoWindowSeconds?: number;
  softDelete: (medicineId: string) => Promise<void>;
  undoDelete: (medicineId: string) => Promise<void>;
  permanentlyDelete: (medicineId: string) => Promise<void>;
  onHideOptimistic: (medicineId: string) => void;
  onRestoreOptimistic: (medicine: Medicine) => void;
  onRestoreReminders?: (medicine: Medicine) => Promise<void>;
  onQueueChange: (items: PendingDeleteItem[]) => void;
  onError?: (error: unknown) => void;
}

/**
 * Pure timer + queue manager for undoable deletes.
 * Supports multiple concurrent deletes with independent countdown timers.
 */
export function createUndoDeleteManager(deps: UndoDeleteDeps) {
  const windowMs = (deps.undoWindowSeconds ?? DEFAULT_UNDO_WINDOW_SECONDS) * 1000;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let queue: PendingDeleteItem[] = [];

  const emit = () => {
    deps.onQueueChange([...queue]);
  };

  const removeFromQueue = (medicineId: string) => {
    queue = queue.filter((item) => item.medicine.id !== medicineId);
    emit();
  };

  const clearTimer = (medicineId: string) => {
    const existing = timers.get(medicineId);
    if (existing) {
      clearTimeout(existing);
      timers.delete(medicineId);
    }
  };

  const requestDelete = async (medicine: Medicine) => {
    const id = medicine.id;
    clearTimer(id);

    deps.onHideOptimistic(id);
    const expiresAt = Date.now() + windowMs;
    queue = [...queue.filter((item) => item.medicine.id !== id), { medicine, expiresAt }];
    emit();

    const timer = setTimeout(async () => {
      timers.delete(id);
      removeFromQueue(id);
      try {
        await deps.permanentlyDelete(id);
      } catch (err) {
        deps.onError?.(err);
      }
    }, windowMs);

    timers.set(id, timer);

    try {
      await deps.softDelete(id);
    } catch (err) {
      clearTimer(id);
      removeFromQueue(id);
      deps.onRestoreOptimistic(medicine);
      deps.onError?.(err);
    }
  };

  const undo = async (medicineId: string) => {
    const entry = queue.find((item) => item.medicine.id === medicineId);
    if (!entry) return;

    clearTimer(medicineId);
    removeFromQueue(medicineId);
    deps.onRestoreOptimistic(entry.medicine);

    try {
      await deps.undoDelete(medicineId);
      if (deps.onRestoreReminders) {
        await deps.onRestoreReminders(entry.medicine);
      }
    } catch (err) {
      deps.onError?.(err);
    }
  };

  const undoLatest = async () => {
    const latest = queue[queue.length - 1];
    if (latest) {
      await undo(latest.medicine.id);
    }
  };

  const dispose = () => {
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
  };

  return {
    requestDelete,
    undo,
    undoLatest,
    dispose,
    getQueue: () => [...queue],
  };
}
