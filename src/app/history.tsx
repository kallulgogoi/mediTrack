import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  isSameDay,
  startOfMonth,
  subMonths,
} from 'date-fns';
import { useRouter } from 'expo-router';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  LoadingSkeleton,
  Screen,
  SectionHeader,
  Snackbar,
} from '@/components';
import { useTodayDoses } from '@/hooks/useTodayDoses';
import { getDoseLogsInRange } from '@/services/doseLogs';
import { isFirebaseConfigured } from '@/services/firebase';
import { useAuthStore } from '@/store/useAuthStore';
import { useMedicinesStore } from '@/store/useMedicinesStore';
import { colors, radius, spacing, typography } from '@/theme';
import { DoseLog, DoseStatus } from '@/types';
import { formatTime12h } from '@/utils/schedule';

type StatusFilter = 'all' | DoseStatus;

export default function HistoryScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const medicines = useMedicinesStore((s) => s.medicines);

  const [currentMonth, setCurrentMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date>(() => new Date());
  const [monthLogs, setMonthLogs] = useState<DoseLog[]>([]);
  const [loadedMonthKey, setLoadedMonthKey] = useState<string | null>(null);
  const currentMonthKey = format(currentMonth, 'yyyy-MM');
  const loading = Boolean(isFirebaseConfigured && user?.uid && loadedMonthKey !== currentMonthKey);

  const [medFilter, setMedFilter] = useState<string | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [snackbar, setSnackbar] = useState<string | null>(null);

  const { doses: selectedDayDoses, isFutureDate, markTaken, markSkipped, undoLog } =
    useTodayDoses(selectedDay);

  useEffect(() => {
    if (!isFirebaseConfigured || !user?.uid) return;
    let cancelled = false;
    const startStr = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
    const endStr = format(endOfMonth(currentMonth), 'yyyy-MM-dd');

    getDoseLogsInRange(user.uid, startStr, endStr)
      .then((data) => {
        if (!cancelled) setMonthLogs(data);
      })
      .catch((err) => console.warn('Failed to fetch month logs:', err))
      .finally(() => {
        if (!cancelled) setLoadedMonthKey(currentMonthKey);
      });

    return () => {
      cancelled = true;
    };
  }, [currentMonth, currentMonthKey, user?.uid]);

  const dayDots = useMemo(() => {
    const map = new Map<string, 'all_taken' | 'partial' | 'missed'>();
    const byDay = new Map<string, DoseLog[]>();

    for (const log of monthLogs) {
      const list = byDay.get(log.scheduledDate) ?? [];
      list.push(log);
      byDay.set(log.scheduledDate, list);
    }

    byDay.forEach((logs, dateStr) => {
      const taken = logs.filter((l) => l.status === 'taken').length;
      const missed = logs.filter((l) => l.status === 'missed').length;
      if (taken === logs.length) {
        map.set(dateStr, 'all_taken');
      } else if (missed > 0 && taken === 0) {
        map.set(dateStr, 'missed');
      } else {
        map.set(dateStr, 'partial');
      }
    });

    return map;
  }, [monthLogs]);

  const calendarCells = useMemo(() => {
    const start = startOfMonth(currentMonth);
    const end = endOfMonth(currentMonth);
    const leadingBlanks = getDay(start);
    const days = eachDayOfInterval({ start, end });
    return { leadingBlanks, days };
  }, [currentMonth]);

  const filteredChronologicalLogs = useMemo(() => {
    return [...monthLogs]
      .filter((l) => {
        if (medFilter !== 'all' && l.medicineId !== medFilter) return false;
        if (statusFilter !== 'all' && l.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) =>
        `${b.scheduledDate}_${b.scheduledTime}`.localeCompare(
          `${a.scheduledDate}_${a.scheduledTime}`
        )
      );
  }, [medFilter, monthLogs, statusFilter]);

  return (
    <Screen edges={['top']} padded={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.title}>Dose History</Text>
          <View style={{ width: 24 }} />
        </View>

        <Card style={styles.calendarCard}>
          <View style={styles.monthHeader}>
            <Pressable
              onPress={() => setCurrentMonth((m) => subMonths(m, 1))}
              hitSlop={10}
            >
              <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
            </Pressable>
            <Text style={styles.monthTitle}>{format(currentMonth, 'MMMM yyyy')}</Text>
            <Pressable
              onPress={() => setCurrentMonth((m) => addMonths(m, 1))}
              hitSlop={10}
            >
              <Ionicons name="chevron-forward" size={22} color={colors.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.weekdayHeader}>
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, idx) => (
              <Text key={idx} style={styles.weekdayText}>
                {d}
              </Text>
            ))}
          </View>

          {loading ? (
            <LoadingSkeleton height={180} />
          ) : (
            <View style={styles.daysGrid}>
              {Array.from({ length: calendarCells.leadingBlanks }).map((_, idx) => (
                <View key={`blank-${idx}`} style={styles.dayCell} />
              ))}
              {calendarCells.days.map((day) => {
                const dateStr = format(day, 'yyyy-MM-dd');
                const selected = isSameDay(day, selectedDay);
                const dotType = dayDots.get(dateStr);
                const dotColor =
                  dotType === 'all_taken'
                    ? colors.success
                    : dotType === 'partial'
                      ? colors.warning
                      : dotType === 'missed'
                        ? colors.danger
                        : 'transparent';

                return (
                  <Pressable
                    key={dateStr}
                    onPress={() => setSelectedDay(day)}
                    style={[styles.dayCell, selected && styles.dayCellSelected]}
                  >
                    <Text
                      style={[styles.dayNum, selected && { color: colors.white }]}
                    >
                      {format(day, 'd')}
                    </Text>
                    <View style={[styles.dot, { backgroundColor: dotColor }]} />
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>

        <SectionHeader
          title={format(selectedDay, 'EEEE, MMM d')}
          subtitle={isFutureDate ? 'Future schedule (view only)' : 'Tap to back-fill or edit status'}
        />

        {selectedDayDoses.length === 0 ? (
          <Card>
            <Text style={styles.mutedText}>No medicines scheduled for this day.</Text>
          </Card>
        ) : (
          <View style={styles.dayDoses}>
            {selectedDayDoses.map((dose) => (
              <Card key={dose.id} style={styles.dayDoseCard}>
                <View style={styles.doseRow}>
                  <View style={styles.doseInfo}>
                    <Text style={styles.doseName}>{dose.medicine.name}</Text>
                    <Text style={styles.doseMeta}>
                      {formatTime12h(dose.scheduledTime)} · {dose.medicine.dosage}{' '}
                      {dose.medicine.unit}
                    </Text>
                  </View>
                  <Badge
                    label={dose.status.toUpperCase()}
                    variant={
                      dose.status === 'taken'
                        ? 'success'
                        : dose.status === 'missed'
                          ? 'danger'
                          : dose.status === 'due'
                            ? 'primary'
                            : 'neutral'
                    }
                  />
                </View>

                {!isFutureDate ? (
                  <View style={styles.editActions}>
                    {dose.status !== 'taken' ? (
                      <Button
                        title="Mark Taken"
                        size="sm"
                        fullWidth={false}
                        onPress={() => {
                          void markTaken(dose).then(() =>
                            setSnackbar(`Logged ${dose.medicine.name} as taken.`)
                          );
                        }}
                      />
                    ) : null}
                    {dose.status !== 'skipped' ? (
                      <Button
                        title="Skip"
                        size="sm"
                        variant="secondary"
                        fullWidth={false}
                        onPress={() => {
                          void markSkipped(dose, 'Forgot').then(() =>
                            setSnackbar(`Marked ${dose.medicine.name} as skipped.`)
                          );
                        }}
                      />
                    ) : null}
                    {dose.log ? (
                      <Button
                        title="Clear"
                        size="sm"
                        variant="ghost"
                        fullWidth={false}
                        onPress={() => {
                          void undoLog(dose).then(() =>
                            setSnackbar(`Cleared log for ${dose.medicine.name}.`)
                          );
                        }}
                      />
                    ) : null}
                  </View>
                ) : null}
              </Card>
            ))}
          </View>
        )}

        <SectionHeader
          title="Chronological Log"
          subtitle={`${filteredChronologicalLogs.length} entries this month`}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {(['all', 'taken', 'missed', 'skipped'] as StatusFilter[]).map((st) => (
            <Chip
              key={st}
              label={st === 'all' ? 'All Statuses' : st.toUpperCase()}
              selected={statusFilter === st}
              onPress={() => setStatusFilter(st)}
            />
          ))}
        </ScrollView>

        {medicines.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            <Chip
              label="All Medicines"
              selected={medFilter === 'all'}
              onPress={() => setMedFilter('all')}
            />
            {medicines.map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                selected={medFilter === m.id}
                onPress={() => setMedFilter(m.id)}
              />
            ))}
          </ScrollView>
        ) : null}

        {filteredChronologicalLogs.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title="No logs match filters"
            description="Try selecting a different month, medicine, or status."
          />
        ) : (
          <View style={styles.logList}>
            {filteredChronologicalLogs.map((log) => (
              <Card key={log.id} style={styles.logItem}>
                <View style={styles.doseRow}>
                  <View style={styles.doseInfo}>
                    <Text style={styles.doseName}>{log.medicineName}</Text>
                    <Text style={styles.doseMeta}>
                      {log.scheduledDate} · {formatTime12h(log.scheduledTime)}
                    </Text>
                  </View>
                  <Badge
                    label={log.status.toUpperCase()}
                    variant={
                      log.status === 'taken'
                        ? 'success'
                        : log.status === 'missed'
                          ? 'danger'
                          : 'neutral'
                    }
                  />
                </View>
              </Card>
            ))}
          </View>
        )}
      </ScrollView>

      <Snackbar
        visible={Boolean(snackbar)}
        message={snackbar ?? ''}
        variant="success"
        onDismiss={() => setSnackbar(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxxl,
    gap: spacing.base,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  title: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  calendarCard: {
    gap: spacing.sm,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthTitle: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  weekdayHeader: {
    flexDirection: 'row',
  },
  weekdayText: {
    ...typography.label,
    color: colors.textMuted,
    width: '14.28%',
    textAlign: 'center',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.28%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    gap: 3,
  },
  dayCellSelected: {
    backgroundColor: colors.primary,
  },
  dayNum: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
  },
  mutedText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  dayDoses: {
    gap: spacing.sm,
  },
  dayDoseCard: {
    gap: spacing.sm,
  },
  doseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  doseInfo: {
    flex: 1,
  },
  doseName: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  doseMeta: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  editActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  filterRow: {
    gap: spacing.sm,
  },
  logList: {
    gap: spacing.sm,
  },
  logItem: {
    paddingVertical: spacing.md,
  },
});
