import { useCallback, useEffect, useRef, useState } from 'react';

import {
  permanentlyDeleteMedicine,
  softDeleteMedicine,
  UNDO_WINDOW_SECONDS,
  undoDeleteMedicine,
} from '@/services/medicines';
import { scheduleMedicineReminders } from '@/services/notifications';
import { useAuthStore } from '@/store/useAuthStore';
import { useMedicinesStore } from '@/store/useMedicinesStore';
import { Medicine } from '@/types';
import {
  createUndoDeleteManager,
  PendingDeleteItem,
} from '@/utils/undoDeleteManager';

export type { PendingDeleteItem };

export function useUndoableDelete(onError?: (message: string) => void) {
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const removeOptimistic = useMedicinesStore((s) => s.removeOptimistic);
  const restoreOptimistic = useMedicinesStore((s) => s.restoreOptimistic);

  const [pendingItems, setPendingItems] = useState<PendingDeleteItem[]>([]);
  const managerRef = useRef<ReturnType<typeof createUndoDeleteManager> | null>(null);

  useEffect(() => {
    if (!user?.uid) {
      return;
    }

    const uid = user.uid;
    const leadMinutes = profile?.reminderLeadMinutes ?? 10;

    const manager = createUndoDeleteManager({
      undoWindowSeconds: UNDO_WINDOW_SECONDS,
      softDelete: (id) => softDeleteMedicine(uid, id, UNDO_WINDOW_SECONDS),
      undoDelete: (id) => undoDeleteMedicine(uid, id),
      permanentlyDelete: (id) => permanentlyDeleteMedicine(uid, id),
      onHideOptimistic: removeOptimistic,
      onRestoreOptimistic: restoreOptimistic,
      onRestoreReminders: (med) => scheduleMedicineReminders(med, leadMinutes),
      onQueueChange: setPendingItems,
      onError: (err) => {
        const msg = err instanceof Error ? err.message : 'Failed to update medicine.';
        onError?.(msg);
      },
    });

    managerRef.current = manager;

    return () => {
      manager.dispose();
      managerRef.current = null;
    };
  }, [onError, profile?.reminderLeadMinutes, removeOptimistic, restoreOptimistic, user?.uid]);

  const requestDelete = useCallback(async (medicine: Medicine) => {
    await managerRef.current?.requestDelete(medicine);
  }, []);

  const undoDelete = useCallback(async (medicineId: string) => {
    await managerRef.current?.undo(medicineId);
  }, []);

  const undoLatest = useCallback(async () => {
    await managerRef.current?.undoLatest();
  }, []);

  const visiblePendingItems = user?.uid ? pendingItems : [];
  const activeItem = visiblePendingItems[visiblePendingItems.length - 1] ?? null;

  return {
    pendingItems: visiblePendingItems,
    activeItem,
    requestDelete,
    undoDelete,
    undoLatest,
    undoWindowSeconds: UNDO_WINDOW_SECONDS,
  };
}
