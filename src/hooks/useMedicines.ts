import { useEffect } from 'react';

import { isFirebaseConfigured } from '@/services/firebase';
import {
  cleanupExpiredPendingDeletes,
  createMedicine as createMedicineDoc,
  MedicineInput,
  subscribeToMedicines,
  updateMedicine as updateMedicineDoc,
} from '@/services/medicines';
import { cancelMedicineReminders, scheduleMedicineReminders } from '@/services/notifications';
import { useAuthStore } from '@/store/useAuthStore';
import { useMedicinesStore } from '@/store/useMedicinesStore';
import { Medicine } from '@/types';

/**
 * Mount once at the root layout to subscribe to the user's medicines
 * and purge any expired soft-deletes left over from a killed session.
 */
export function useMedicinesListener() {
  const user = useAuthStore((s) => s.user);
  const setMedicines = useMedicinesStore((s) => s.setMedicines);
  const setLoading = useMedicinesStore((s) => s.setLoading);
  const setError = useMedicinesStore((s) => s.setError);
  const reset = useMedicinesStore((s) => s.reset);

  useEffect(() => {
    if (!isFirebaseConfigured || !user?.uid) {
      reset();
      return;
    }

    setLoading(true);
    cleanupExpiredPendingDeletes(user.uid).catch((err) => {
      console.warn('Failed to cleanup expired pending deletes:', err);
    });

    const unsubscribe = subscribeToMedicines(
      user.uid,
      (items) => {
        setMedicines(items);
      },
      (err) => {
        setError(err.message);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [reset, setError, setLoading, setMedicines, user?.uid]);
}

export function useMedicines() {
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const medicines = useMedicinesStore((s) => s.medicines);
  const loading = useMedicinesStore((s) => s.loading);
  const initialized = useMedicinesStore((s) => s.initialized);
  const error = useMedicinesStore((s) => s.error);
  const addOptimistic = useMedicinesStore((s) => s.addOptimistic);
  const updateOptimistic = useMedicinesStore((s) => s.updateOptimistic);
  const removeOptimistic = useMedicinesStore((s) => s.removeOptimistic);

  const leadMinutes = profile?.reminderLeadMinutes ?? 10;

  const createMedicine = async (input: MedicineInput): Promise<Medicine> => {
    if (!user?.uid) {
      throw new Error('You must be signed in to add a medicine.');
    }
    const created = await createMedicineDoc(user.uid, input);
    addOptimistic(created);
    await scheduleMedicineReminders(created, leadMinutes);
    return created;
  };

  const updateMedicine = async (
    medicineId: string,
    updates: Partial<MedicineInput>
  ): Promise<void> => {
    if (!user?.uid) {
      throw new Error('You must be signed in to update a medicine.');
    }
    const previous = medicines.find((m) => m.id === medicineId);
    updateOptimistic(medicineId, updates);

    try {
      await updateMedicineDoc(user.uid, medicineId, updates);
      if (previous) {
        await scheduleMedicineReminders({ ...previous, ...updates }, leadMinutes);
      }
    } catch (err) {
      if (previous) {
        updateOptimistic(medicineId, previous);
      }
      throw err;
    }
  };

  const togglePauseMedicine = async (medicine: Medicine): Promise<void> => {
    const nextActive = !medicine.isActive;
    await updateMedicine(medicine.id, { isActive: nextActive });
    if (!nextActive) {
      await cancelMedicineReminders(medicine.id);
    }
  };

  return {
    medicines,
    loading,
    initialized,
    error,
    createMedicine,
    updateMedicine,
    togglePauseMedicine,
    removeOptimistic,
  };
}
