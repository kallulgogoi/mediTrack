import { create } from 'zustand';

import { Medicine } from '@/types';

interface MedicinesState {
  medicines: Medicine[];
  loading: boolean;
  initialized: boolean;
  error: string | null;
  setMedicines: (medicines: Medicine[]) => void;
  addOptimistic: (medicine: Medicine) => void;
  updateOptimistic: (medicineId: string, patch: Partial<Medicine>) => void;
  removeOptimistic: (medicineId: string) => void;
  restoreOptimistic: (medicine: Medicine) => void;
  setLoading: (loading: boolean) => void;
  setInitialized: (initialized: boolean) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useMedicinesStore = create<MedicinesState>((set) => ({
  medicines: [],
  loading: false,
  initialized: false,
  error: null,

  setMedicines: (medicines) => set({ medicines, initialized: true, loading: false, error: null }),

  addOptimistic: (medicine) =>
    set((state) => ({
      medicines: [medicine, ...state.medicines.filter((m) => m.id !== medicine.id)],
    })),

  updateOptimistic: (medicineId, patch) =>
    set((state) => ({
      medicines: state.medicines.map((m) => (m.id === medicineId ? { ...m, ...patch } : m)),
    })),

  removeOptimistic: (medicineId) =>
    set((state) => ({
      medicines: state.medicines.filter((m) => m.id !== medicineId),
    })),

  restoreOptimistic: (medicine) =>
    set((state) => {
      if (state.medicines.some((m) => m.id === medicine.id)) {
        return state;
      }
      return { medicines: [medicine, ...state.medicines] };
    }),

  setLoading: (loading) => set({ loading }),
  setInitialized: (initialized) => set({ initialized }),
  setError: (error) => set({ error, loading: false }),
  reset: () => set({ medicines: [], loading: false, initialized: false, error: null }),
}));
