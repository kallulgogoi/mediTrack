import { createUndoDeleteManager, PendingDeleteItem } from '@/utils/undoDeleteManager';
import { Medicine } from '@/types';

function makeMedicine(id: string, name: string): Medicine {
  return {
    id,
    name,
    dosage: 500,
    unit: 'mg',
    form: 'tablet',
    color: '#4F8CFF',
    icon: 'medkit',
    notes: '',
    schedule: {
      type: 'daily',
      daysOfWeek: [],
      intervalDays: 1,
      times: [{ id: 'd1', time: '08:00' }],
    },
    startDate: '2026-03-01',
    endDate: null,
    instructions: 'anytime',
    stock: null,
    isActive: true,
    deletedAt: null,
    pendingDeleteUntil: null,
    createdAt: '2026-03-01T00:00:00.000Z',
    updatedAt: '2026-03-01T00:00:00.000Z',
  };
}

describe('createUndoDeleteManager', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('hides medicine immediately and permanently deletes after the 10s window', async () => {
    const softDelete = jest.fn().mockResolvedValue(undefined);
    const undoDelete = jest.fn().mockResolvedValue(undefined);
    const permanentlyDelete = jest.fn().mockResolvedValue(undefined);
    const onHideOptimistic = jest.fn();
    const onRestoreOptimistic = jest.fn();
    let latestQueue: PendingDeleteItem[] = [];

    const manager = createUndoDeleteManager({
      undoWindowSeconds: 10,
      softDelete,
      undoDelete,
      permanentlyDelete,
      onHideOptimistic,
      onRestoreOptimistic,
      onQueueChange: (items) => {
        latestQueue = items;
      },
    });

    const med = makeMedicine('m1', 'Aspirin');
    await manager.requestDelete(med);

    expect(onHideOptimistic).toHaveBeenCalledWith('m1');
    expect(softDelete).toHaveBeenCalledWith('m1');
    expect(latestQueue).toHaveLength(1);
    expect(permanentlyDelete).not.toHaveBeenCalled();

    jest.advanceTimersByTime(9999);
    expect(permanentlyDelete).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    expect(permanentlyDelete).toHaveBeenCalledWith('m1');
    expect(latestQueue).toHaveLength(0);
    manager.dispose();
  });

  it('cancels permanent delete and restores medicine when UNDO is tapped in time', async () => {
    const softDelete = jest.fn().mockResolvedValue(undefined);
    const undoDelete = jest.fn().mockResolvedValue(undefined);
    const permanentlyDelete = jest.fn().mockResolvedValue(undefined);
    const onHideOptimistic = jest.fn();
    const onRestoreOptimistic = jest.fn();
    const onRestoreReminders = jest.fn().mockResolvedValue(undefined);
    let latestQueue: PendingDeleteItem[] = [];

    const manager = createUndoDeleteManager({
      undoWindowSeconds: 10,
      softDelete,
      undoDelete,
      permanentlyDelete,
      onHideOptimistic,
      onRestoreOptimistic,
      onRestoreReminders,
      onQueueChange: (items) => {
        latestQueue = items;
      },
    });

    const med = makeMedicine('m1', 'Aspirin');
    await manager.requestDelete(med);

    jest.advanceTimersByTime(4000);
    await manager.undo('m1');

    expect(undoDelete).toHaveBeenCalledWith('m1');
    expect(onRestoreOptimistic).toHaveBeenCalledWith(med);
    expect(onRestoreReminders).toHaveBeenCalledWith(med);
    expect(latestQueue).toHaveLength(0);

    await jest.advanceTimersByTimeAsync(10000);
    expect(permanentlyDelete).not.toHaveBeenCalled();
    manager.dispose();
  });

  it('handles two rapid deletes independently and undoes only the targeted one', async () => {
    const softDelete = jest.fn().mockResolvedValue(undefined);
    const undoDelete = jest.fn().mockResolvedValue(undefined);
    const permanentlyDelete = jest.fn().mockResolvedValue(undefined);
    const onHideOptimistic = jest.fn();
    const onRestoreOptimistic = jest.fn();
    let latestQueue: PendingDeleteItem[] = [];

    const manager = createUndoDeleteManager({
      undoWindowSeconds: 10,
      softDelete,
      undoDelete,
      permanentlyDelete,
      onHideOptimistic,
      onRestoreOptimistic,
      onQueueChange: (items) => {
        latestQueue = items;
      },
    });

    const med1 = makeMedicine('m1', 'Aspirin');
    const med2 = makeMedicine('m2', 'Vitamin D');

    await manager.requestDelete(med1);
    jest.advanceTimersByTime(3000);
    await manager.requestDelete(med2);

    expect(latestQueue.map((i) => i.medicine.id)).toEqual(['m1', 'm2']);

    // Undo the latest (med2)
    await manager.undoLatest();
    expect(undoDelete).toHaveBeenCalledWith('m2');
    expect(onRestoreOptimistic).toHaveBeenCalledWith(med2);
    expect(latestQueue.map((i) => i.medicine.id)).toEqual(['m1']);

    // Advance 7s more so med1's 10s timer expires
    await jest.advanceTimersByTimeAsync(7000);
    expect(permanentlyDelete).toHaveBeenCalledTimes(1);
    expect(permanentlyDelete).toHaveBeenCalledWith('m1');
    expect(latestQueue).toHaveLength(0);
    manager.dispose();
  });

  it('rolls back optimistic hide if softDelete fails', async () => {
    const softDelete = jest.fn().mockRejectedValue(new Error('Network error'));
    const undoDelete = jest.fn();
    const permanentlyDelete = jest.fn();
    const onHideOptimistic = jest.fn();
    const onRestoreOptimistic = jest.fn();
    const onError = jest.fn();
    let latestQueue: PendingDeleteItem[] = [];

    const manager = createUndoDeleteManager({
      undoWindowSeconds: 10,
      softDelete,
      undoDelete,
      permanentlyDelete,
      onHideOptimistic,
      onRestoreOptimistic,
      onQueueChange: (items) => {
        latestQueue = items;
      },
      onError,
    });

    const med = makeMedicine('m1', 'Aspirin');
    await manager.requestDelete(med);

    expect(onRestoreOptimistic).toHaveBeenCalledWith(med);
    expect(onError).toHaveBeenCalled();
    expect(latestQueue).toHaveLength(0);
    manager.dispose();
  });
});
