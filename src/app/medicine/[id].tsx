import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addDays, format } from 'date-fns';
import { useLocalSearchParams, useRouter } from 'expo-router';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  ProgressRing,
  Screen,
  SectionHeader,
  Snackbar,
} from '@/components';
import { useMedicines } from '@/hooks/useMedicines';
import { useUndoableDelete } from '@/hooks/useUndoableDelete';
import { getMedicineDoseLogs } from '@/services/medicines';
import { useAuthStore } from '@/store/useAuthStore';
import { colors, radius, spacing, typography } from '@/theme';
import { DoseLog } from '@/types';
import {
  formatScheduleSummary,
  formatTime12h,
  getDosesForDate,
} from '@/utils/schedule';
import { estimateRefillDate } from '@/utils/refill';

export default function MedicineDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { medicines, togglePauseMedicine } = useMedicines();
  const [logs, setLogs] = useState<DoseLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(() => Boolean(user?.uid && id));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { activeItem, requestDelete, undoLatest, undoWindowSeconds } = useUndoableDelete(
    (msg) => setErrorMsg(msg)
  );

  const medicine = useMemo(
    () => medicines.find((m) => m.id === id),
    [id, medicines]
  );

  useEffect(() => {
    if (!user?.uid || !id) {
      return;
    }

    let cancelled = false;
    getMedicineDoseLogs(user.uid, id, 30)
      .then((data) => {
        if (!cancelled) setLogs(data);
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn('Failed to fetch medicine logs:', err);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLogs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, user?.uid]);

  const upcomingDoses = useMemo(() => {
    if (!medicine || !medicine.isActive) return [];
    const results: { dateLabel: string; timeLabel: string; key: string }[] = [];
    const today = new Date();

    for (let offset = 0; offset < 30 && results.length < 5; offset += 1) {
      const target = addDays(today, offset);
      const doses = getDosesForDate(medicine, target);
      for (const dose of doses) {
        if (results.length >= 5) break;
        results.push({
          key: `${dose.scheduledDate}_${dose.doseTimeId}`,
          dateLabel: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : format(target, 'EEE, MMM d'),
          timeLabel: formatTime12h(dose.time),
        });
      }
    }
    return results;
  }, [medicine]);

  const adherence = useMemo(() => {
    if (logs.length === 0) return { rate: 0, takenCount: 0, total: 0 };
    const takenCount = logs.filter((l) => l.status === 'taken').length;
    return {
      rate: takenCount / logs.length,
      takenCount,
      total: logs.length,
    };
  }, [logs]);

  if (!medicine) {
    return (
      <Screen>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
          </Pressable>
        </View>
        <EmptyState
          icon="medkit-outline"
          title={activeItem ? 'Medicine deleted' : 'Medicine not found'}
          description={
            activeItem
              ? 'Tap UNDO below to restore this medicine.'
              : 'This medicine may have been deleted.'
          }
          actionLabel="Go Back"
          onAction={() => router.back()}
        />
        <Snackbar
          visible={Boolean(activeItem)}
          message={activeItem ? `${activeItem.medicine.name} deleted.` : ''}
          variant="warning"
          durationMs={undoWindowSeconds * 1000}
          showCountdown
          actionLabel="UNDO"
          onAction={() => {
            void undoLatest();
          }}
          onDismiss={() => {}}
        />
      </Screen>
    );
  }

  const isLowStock =
    medicine.stock != null && medicine.stock.remaining <= medicine.stock.refillThreshold;
  const refillEstimate = estimateRefillDate(medicine);

  return (
    <Screen scroll>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Medicine Details
        </Text>
        <Pressable
          onPress={() =>
            router.push({ pathname: '/medicine/form', params: { id: medicine.id } })
          }
          hitSlop={10}
        >
          <Ionicons name="create-outline" size={22} color={colors.primary} />
        </Pressable>
      </View>

      <Card elevated style={styles.heroCard}>
        <View style={styles.heroRow}>
          <View style={[styles.heroIcon, { backgroundColor: `${medicine.color}26` }]}>
            <Ionicons
              name={(medicine.icon as keyof typeof Ionicons.glyphMap) || 'medkit'}
              size={28}
              color={medicine.color}
            />
          </View>
          <View style={styles.heroText}>
            <View style={styles.heroTitleRow}>
              <Text style={styles.medName}>{medicine.name}</Text>
              <Badge
                label={medicine.isActive ? 'Active' : 'Paused'}
                variant={medicine.isActive ? 'success' : 'warning'}
              />
            </View>
            <Text style={styles.medMeta}>
              {medicine.dosage} {medicine.unit} · {medicine.form} · {medicine.instructions}
            </Text>
          </View>
        </View>

        {medicine.notes ? <Text style={styles.notes}>{medicine.notes}</Text> : null}

        {medicine.stock ? (
          <View style={[styles.stockRow, isLowStock && styles.stockLow]}>
            <Ionicons
              name={isLowStock ? 'alert-circle-outline' : 'cube-outline'}
              size={16}
              color={isLowStock ? colors.warning : colors.textSecondary}
            />
            <Text style={[styles.stockText, isLowStock && { color: colors.warning }]}>
              {medicine.stock.remaining} {medicine.unit} remaining (refill alert at{' '}
              {medicine.stock.refillThreshold})
              {refillEstimate.runOutDate
                ? ` · Runs out ~${refillEstimate.runOutDate} (${refillEstimate.daysLeft}d)`
                : ''}
            </Text>
          </View>
        ) : null}
      </Card>

      <SectionHeader title="Adherence" subtitle="Based on recent logged doses" />
      <Card style={styles.adherenceCard}>
        <ProgressRing
          progress={adherence.rate}
          size={92}
          strokeWidth={9}
          color={adherence.rate >= 0.8 ? colors.success : colors.primary}
          sublabel={adherence.total > 0 ? `${adherence.takenCount}/${adherence.total}` : 'No logs'}
        />
        <View style={styles.adherenceInfo}>
          <Text style={styles.adherenceTitle}>
            {adherence.total > 0
              ? `${Math.round(adherence.rate * 100)}% adherence`
              : 'No doses logged yet'}
          </Text>
          <Text style={styles.adherenceSubtitle}>
            {adherence.total > 0
              ? `${adherence.takenCount} taken out of ${adherence.total} recent logged doses.`
              : 'Logs will appear here once you mark doses as taken or skipped.'}
          </Text>
        </View>
      </Card>

      <SectionHeader title="Schedule" />
      <Card style={styles.sectionCard}>
        <Text style={styles.scheduleSummary}>{formatScheduleSummary(medicine.schedule)}</Text>
        <Text style={styles.dateRange}>
          Starts {medicine.startDate}
          {medicine.endDate ? ` · Ends ${medicine.endDate}` : ' · Ongoing'}
        </Text>
      </Card>

      <SectionHeader title="Upcoming Doses" />
      <Card style={styles.sectionCard}>
        {upcomingDoses.length === 0 ? (
          <Text style={styles.mutedText}>
            {medicine.isActive ? 'No upcoming doses in the next 30 days.' : 'Reminders are paused.'}
          </Text>
        ) : (
          upcomingDoses.map((dose) => (
            <View key={dose.key} style={styles.listRow}>
              <Text style={styles.rowLeft}>{dose.dateLabel}</Text>
              <Text style={styles.rowRight}>{dose.timeLabel}</Text>
            </View>
          ))
        )}
      </Card>

      <SectionHeader title="Recent History" />
      <Card style={styles.sectionCard}>
        {loadingLogs ? (
          <LoadingSkeleton height={44} />
        ) : logs.length === 0 ? (
          <Text style={styles.mutedText}>No dose history recorded for this medicine yet.</Text>
        ) : (
          logs.slice(0, 10).map((log) => (
            <View key={log.id} style={styles.listRow}>
              <Text style={styles.rowLeft}>
                {log.scheduledDate} at {formatTime12h(log.scheduledTime)}
              </Text>
              <Badge
                label={log.status.toUpperCase()}
                variant={
                  log.status === 'taken'
                    ? 'success'
                    : log.status === 'skipped'
                      ? 'warning'
                      : 'danger'
                }
              />
            </View>
          ))
        )}
      </Card>

      <View style={styles.actionsCol}>
        <Button
          title="Edit Medicine"
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/medicine/form', params: { id: medicine.id } })
          }
        />
        <Button
          title={medicine.isActive ? 'Pause Medicine' : 'Resume Medicine'}
          variant="secondary"
          onPress={() => {
            togglePauseMedicine(medicine).catch((err) =>
              setErrorMsg(err instanceof Error ? err.message : 'Failed to update medicine.')
            );
          }}
        />
        <Button
          title="Delete Medicine"
          variant="danger"
          onPress={() => {
            void requestDelete(medicine);
          }}
        />
      </View>

      <Snackbar
        visible={Boolean(errorMsg)}
        message={errorMsg ?? ''}
        variant="error"
        onDismiss={() => setErrorMsg(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  backBtn: {
    padding: 2,
  },
  headerTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    flex: 1,
  },
  heroCard: {
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: {
    flex: 1,
    gap: 4,
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  medName: {
    ...typography.h2,
    color: colors.textPrimary,
    flex: 1,
  },
  medMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    textTransform: 'capitalize',
  },
  notes: {
    ...typography.body,
    color: colors.textSecondary,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  stockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  stockLow: {
    backgroundColor: colors.warningMuted,
  },
  stockText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  adherenceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
    marginBottom: spacing.lg,
  },
  adherenceInfo: {
    flex: 1,
    gap: 4,
  },
  adherenceTitle: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  adherenceSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  sectionCard: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  scheduleSummary: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  dateRange: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  mutedText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowLeft: {
    ...typography.body,
    color: colors.textPrimary,
  },
  rowRight: {
    ...typography.bodyMedium,
    color: colors.primary,
  },
  actionsCol: {
    gap: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
});
