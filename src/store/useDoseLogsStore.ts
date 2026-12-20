import { create } from 'zustand';

import { DoseLog } from '@/types';

export type PermissionState = 'granted' | 'denied' | 'undetermined';

interface DoseLogsState {
  logs: DoseLog[];
  loading: boolean;
  initialized: boolean;
  error: string | null;
  permissionStatus: PermissionState;
  setLogs: (logs: DoseLog[]) => void;
  upsertOptimistic: (log: DoseLog) => void;
  removeOptimistic: (logId: string) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setPermissionStatus: (status: PermissionState) => void;
  reset: () => void;
}

export const useDoseLogsStore = create<DoseLogsState>((set) => ({
  logs: [],
  loading: false,
  initialized: false,
  error: null,
  permissionStatus: 'undetermined',

  setLogs: (logs) => set({ logs, initialized: true, loading: false, error: null }),

  upsertOptimistic: (log) =>
    set((state) => ({
      logs: [log, ...state.logs.filter((l) => l.id !== log.id)],
    })),

  removeOptimistic: (logId) =>
    set((state) => ({
      logs: state.logs.filter((l) => l.id !== logId),
    })),

  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error, loading: false }),
  setPermissionStatus: (permissionStatus) => set({ permissionStatus }),
  reset: () =>
    set({
      logs: [],
      loading: false,
      initialized: false,
      error: null,
    }),
}));
