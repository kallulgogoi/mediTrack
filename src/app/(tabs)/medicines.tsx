import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import {
  BottomSheet,
  Button,
  Chip,
  EmptyState,
  Input,
  LoadingSkeleton,
  Screen,
  SectionHeader,
  Snackbar,
} from '@/components';
import { MedicineCard } from '@/components/MedicineCard';
import { useMedicines } from '@/hooks/useMedicines';
import { useUndoableDelete } from '@/hooks/useUndoableDelete';
import { colors, radius, shadows, spacing, typography } from '@/theme';
import { Medicine } from '@/types';

type FilterMode = 'all' | 'active' | 'paused';

export default function MedicinesScreen() {
  const router = useRouter();
  const { medicines, loading, initialized, togglePauseMedicine } = useMedicines();
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [menuMedicine, setMenuMedicine] = useState<Medicine | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { activeItem, pendingItems, requestDelete, undoLatest, undoWindowSeconds } =
    useUndoableDelete((msg) => setErrorMsg(msg));

  const filteredMedicines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return medicines.filter((med) => {
      if (filter === 'active' && !med.isActive) return false;
      if (filter === 'paused' && med.isActive) return false;
      if (q) {
        const matchesName = med.name.toLowerCase().includes(q);
        const matchesNotes = med.notes.toLowerCase().includes(q);
        return matchesName || matchesNotes;
      }
      return true;
    });
  }, [filter, medicines, searchQuery]);

  const handleTogglePause = async (med: Medicine) => {
    setMenuMedicine(null);
    try {
      await togglePauseMedicine(med);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update medicine.');
    }
  };

  const handleDelete = async (med: Medicine) => {
    setMenuMedicine(null);
    await requestDelete(med);
  };

  const undoMessage = activeItem
    ? pendingItems.length > 1
      ? `Deleted ${activeItem.medicine.name} (+${pendingItems.length - 1} more)`
      : `${activeItem.medicine.name} deleted.`
    : '';

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <SectionHeader
          title="Medicines"
          subtitle={`${medicines.length} ${medicines.length === 1 ? 'medicine' : 'medicines'} saved`}
        />

        <Input
          placeholder="Search medicines..."
          leftIcon="search-outline"
          rightIcon={searchQuery ? 'close-circle' : undefined}
          onRightIconPress={searchQuery ? () => setSearchQuery('') : undefined}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />

        <View style={styles.filterRow}>
          <Chip
            label={`All (${medicines.length})`}
            selected={filter === 'all'}
            onPress={() => setFilter('all')}
          />
          <Chip
            label={`Active (${medicines.filter((m) => m.isActive).length})`}
            selected={filter === 'active'}
            onPress={() => setFilter('active')}
          />
          <Chip
            label={`Paused (${medicines.filter((m) => !m.isActive).length})`}
            selected={filter === 'paused'}
            onPress={() => setFilter('paused')}
          />
        </View>
      </View>

      {loading && !initialized ? (
        <View style={styles.skeletonList}>
          <LoadingSkeleton height={96} borderRadius={radius.lg} />
          <LoadingSkeleton height={96} borderRadius={radius.lg} />
          <LoadingSkeleton height={96} borderRadius={radius.lg} />
        </View>
      ) : (
        <FlatList
          data={filteredMedicines}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            filteredMedicines.length === 0 && styles.emptyListContent,
          ]}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <MedicineCard
              medicine={item}
              onPress={() =>
                router.push({ pathname: '/medicine/[id]', params: { id: item.id } })
              }
              onLongPress={() => setMenuMedicine(item)}
              onMenuPress={() => setMenuMedicine(item)}
            />
          )}
          ListEmptyComponent={
            medicines.length === 0 ? (
              <EmptyState
                icon="medkit-outline"
                title="No medicines added yet"
                description="Add your prescriptions, vitamins, or supplements to track doses and get reminders."
                actionLabel="Add Medicine"
                onAction={() => router.push('/medicine/form')}
              />
            ) : (
              <EmptyState
                icon="search-outline"
                title="No matching medicines"
                description="Try clearing your search or switching the status filter."
                actionLabel="Clear Filters"
                onAction={() => {
                  setSearchQuery('');
                  setFilter('all');
                }}
              />
            )
          }
        />
      )}

      <Pressable
        onPress={() => router.push('/medicine/form')}
        accessibilityLabel="Add medicine"
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
      >
        <Ionicons name="add" size={28} color={colors.white} />
      </Pressable>

      <BottomSheet
        visible={Boolean(menuMedicine)}
        onClose={() => setMenuMedicine(null)}
        title={menuMedicine?.name ?? 'Medicine Actions'}
      >
        {menuMedicine ? (
          <View style={styles.sheetActions}>
            <Button
              title="Edit Medicine"
              variant="secondary"
              leftIcon={<Ionicons name="create-outline" size={18} color={colors.textPrimary} />}
              onPress={() => {
                const targetId = menuMedicine.id;
                setMenuMedicine(null);
                router.push({ pathname: '/medicine/form', params: { id: targetId } });
              }}
            />
            <Button
              title={menuMedicine.isActive ? 'Pause Reminders' : 'Resume Reminders'}
              variant="secondary"
              leftIcon={
                <Ionicons
                  name={menuMedicine.isActive ? 'pause-circle-outline' : 'play-circle-outline'}
                  size={18}
                  color={colors.textPrimary}
                />
              }
              onPress={() => handleTogglePause(menuMedicine)}
            />
            <Button
              title="Delete Medicine"
              variant="danger"
              leftIcon={<Ionicons name="trash-outline" size={18} color={colors.white} />}
              onPress={() => handleDelete(menuMedicine)}
            />
            <Text style={styles.sheetHint}>
              Long-press any medicine card to open this menu quickly.
            </Text>
          </View>
        ) : null}
      </BottomSheet>

      <Snackbar
        visible={Boolean(activeItem)}
        message={undoMessage}
        variant="warning"
        durationMs={undoWindowSeconds * 1000}
        showCountdown
        actionLabel="UNDO"
        onAction={() => {
          void undoLatest();
        }}
        onDismiss={() => {}}
      />

      <Snackbar
        visible={Boolean(errorMsg) && !activeItem}
        message={errorMsg ?? ''}
        variant="error"
        onDismiss={() => setErrorMsg(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: spacing.sm,
    gap: spacing.md,
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  skeletonList: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  listContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.xs,
    paddingBottom: 96,
    gap: spacing.md,
  },
  emptyListContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    width: 58,
    height: 58,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.lg,
  },
  fabPressed: {
    backgroundColor: colors.primaryPressed,
    transform: [{ scale: 0.96 }],
  },
  sheetActions: {
    gap: spacing.md,
  },
  sheetHint: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
});
