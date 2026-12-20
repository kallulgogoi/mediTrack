import React, { useMemo, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import {
  addDays,
  differenceInMinutes,
  format,
  isSameDay,
  parseISO,
  startOfDay,
  subDays,
} from 'date-fns';
import { useLocalSearchParams, useRouter } from 'expo-router';

import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  LoadingSkeleton,
  ProgressRing,
  Screen,
  SectionHeader,
  Snackbar,
} from '@/components';
import { DoseCard } from '@/components/DoseCard';
import { useTodayDoses } from '@/hooks/useTodayDoses';
import { DoseItem, parseScheduledDateTime } from '@/services/doseEngine';
import { SKIP_REASONS } from '@/services/doseLogs';
import { getNotificationPermissionStatus } from '@/services/notifications';
import { useAuthStore } from '@/store/useAuthStore';
import { useDoseLogsStore } from '@/store/useDoseLogsStore';
import { colors, radius, spacing, typography } from '@/theme';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function TodayScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; focusDose?: string }>();
  const profile = useAuthStore((s) => s.profile);
  const permissionStatus = useDoseLogsStore((s) => s.permissionStatus);
  const setPermissionStatus = useDoseLogsStore((s) => s.setPermissionStatus);

  const [manualDate, setManualDate] = useState<Date | null>(null);
  const selectedDate = useMemo(() => {
    if (manualDate) return manualDate;
    if (params.date) {
      const parsed = parseISO(params.date);
      if (!Number.isNaN(parsed.getTime())) {
        return startOfDay(parsed);
      }
    }
    return startOfDay(new Date());
  }, [manualDate, params.date]);
  const [refreshing, setRefreshing] = useState(false);

  const [menuDose, setMenuDose] = useState<DoseItem | null>(null);
  const [skipDose, setSkipDose] = useState<DoseItem | null>(null);
  const [selectedSkipReason, setSelectedSkipReason] = useState<string>('Forgot');
  const [noteDose, setNoteDose] = useState<DoseItem | null>(null);
  const [noteText, setNoteText] = useState('');
  const [customTimeDose, setCustomTimeDose] = useState<DoseItem | null>(null);
  const [customTimeValue, setCustomTimeValue] = useState<Date>(() => new Date());

  const [snackbar, setSnackbar] = useState<{
    message: string;
    variant: 'info' | 'success' | 'warning' | 'error';
  } | null>(null);

  const {
    doses,
    groups,
    totalCount,
    takenCount,
    dueDoses,
    streak,
    isFutureDate,
    isToday,
    loading,
    initialized,
    markTaken,
    markAllDueTaken,
    markSkipped,
    undoLog,
    saveNote,
  } = useTodayDoses(selectedDate);

  const netInfo = NetInfo.useNetInfo();
  const isOffline = netInfo.isConnected === false;

  const nextDoseCountdown = useMemo(() => {
    if (!isToday) return null;
    const now = new Date();
    const upcoming = doses.find(
      (d) => (d.status === 'due' || d.status === 'upcoming') &&
        differenceInMinutes(parseScheduledDateTime(d.scheduledDate, d.scheduledTime), now) >= -5
    );
    if (!upcoming) return null;
    const mins = Math.max(
      0,
      differenceInMinutes(
        parseScheduledDateTime(upcoming.scheduledDate, upcoming.scheduledTime),
        now
      )
    );
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    const timeText = hrs > 0 ? `${hrs}h ${remMins}m` : `${remMins}m`;
    return {
      medicineName: upcoming.medicine.name,
      label: mins === 0 ? 'Due now' : `in ${timeText}`,
    };
  }, [doses, isToday]);

  const weekDays = useMemo(() => {
    const today = startOfDay(new Date());
    return Array.from({ length: 7 }, (_, i) => addDays(subDays(today, 3), i));
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const status = await getNotificationPermissionStatus();
      setPermissionStatus(status);
    } finally {
      setRefreshing(false);
    }
  };

  const handleMarkTaken = async (dose: DoseItem, takenAt?: Date) => {
    try {
      const res = await markTaken(dose, takenAt);
      if (res?.lowStockWarning && res.remainingStock !== null) {
        setSnackbar({
          message: `Low stock alert: ${dose.medicine.name} has ${res.remainingStock} ${dose.medicine.unit} left.`,
          variant: 'warning',
        });
      } else {
        setSnackbar({
          message: `Marked ${dose.medicine.name} as taken.`,
          variant: 'success',
        });
      }
    } catch (err) {
      setSnackbar({
        message: err instanceof Error ? err.message : 'Failed to log dose.',
        variant: 'error',
      });
    }
  };

  const handleTakeAllDue = async () => {
    try {
      await markAllDueTaken();
      setSnackbar({
        message: `Marked ${dueDoses.length} due doses as taken.`,
        variant: 'success',
      });
    } catch (err) {
      setSnackbar({
        message: err instanceof Error ? err.message : 'Failed to log due doses.',
        variant: 'error',
      });
    }
  };

  const handleConfirmSkip = async () => {
    if (!skipDose) return;
    const target = skipDose;
    setSkipDose(null);
    try {
      await markSkipped(target, selectedSkipReason);
      setSnackbar({ message: `Skipped ${target.medicine.name}.`, variant: 'info' });
    } catch (err) {
      setSnackbar({
        message: err instanceof Error ? err.message : 'Failed to skip dose.',
        variant: 'error',
      });
    }
  };

  const handleSaveNote = async () => {
    if (!noteDose) return;
    const target = noteDose;
    setNoteDose(null);
    try {
      await saveNote(target, noteText);
      setSnackbar({ message: 'Note saved.', variant: 'success' });
    } catch (err) {
      setSnackbar({
        message: err instanceof Error ? err.message : 'Failed to save note.',
        variant: 'error',
      });
    }
  };

  const handleCustomTimeChange = (event: DateTimePickerEvent, date?: Date) => {
    if (Platform.OS === 'android') {
      const target = customTimeDose;
      setCustomTimeDose(null);
      if (event.type === 'set' && date && target) {
        void handleMarkTaken(target, date);
      }
      return;
    }
    if (date) {
      setCustomTimeValue(date);
    }
  };

  const progress = totalCount > 0 ? takenCount / totalCount : 0;
  const firstName = profile?.displayName?.split(' ')[0] ?? '';

  return (
    <Screen edges={['top']} padded={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void handleRefresh();
            }}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.headerRow}>
          <View style={styles.header}>
            <Text style={styles.greeting}>
              {getGreeting()}
              {firstName ? `, ${firstName}` : ''}
            </Text>
            <Text style={styles.dateTitle}>
              {isToday ? 'Today · ' : ''}
              {format(selectedDate, 'EEEE, MMM d')}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/history')}
            hitSlop={10}
            accessibilityLabel="Open dose history"
            style={styles.historyBtn}
          >
            <Ionicons name="calendar-outline" size={22} color={colors.textPrimary} />
          </Pressable>
        </View>

        {isOffline ? (
          <Card style={styles.offlineBanner}>
            <View style={styles.bannerRow}>
              <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
              <Text style={styles.bannerText}>
                Offline — changes are cached locally and will sync automatically.
              </Text>
            </View>
          </Card>
        ) : null}

        {nextDoseCountdown ? (
          <Card style={styles.countdownCard}>
            <View style={styles.bannerRow}>
              <Ionicons name="time-outline" size={18} color={colors.primary} />
              <Text style={styles.bannerText}>
                Next dose: {nextDoseCountdown.medicineName} ({nextDoseCountdown.label})
              </Text>
            </View>
          </Card>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.weekStrip}
        >
          {weekDays.map((day) => {
            const active = isSameDay(day, selectedDate);
            const today = isSameDay(day, new Date());
            return (
              <Pressable
                key={day.toISOString()}
                onPress={() => setManualDate(day)}
                style={[styles.dayPill, active && styles.dayPillActive]}
              >
                <Text style={[styles.dayName, active && styles.dayTextActive]}>
                  {format(day, 'EEE')}
                </Text>
                <Text style={[styles.dayNum, active && styles.dayTextActive]}>
                  {format(day, 'd')}
                </Text>
                {today ? <View style={[styles.todayDot, active && styles.todayDotActive]} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {permissionStatus === 'denied' ? (
          <Card style={styles.permissionBanner}>
            <View style={styles.bannerRow}>
              <Ionicons name="notifications-off-outline" size={20} color={colors.warning} />
              <Text style={styles.bannerText}>
                Notifications are disabled. Enable them in system settings so you never miss a dose.
              </Text>
              <Button
                title="Settings"
                size="sm"
                variant="secondary"
                fullWidth={false}
                onPress={() => {
                  void Linking.openSettings();
                }}
              />
            </View>
          </Card>
        ) : permissionStatus === 'undetermined' ? (
          <Card style={styles.permissionPrompt}>
            <View style={styles.bannerRow}>
              <Ionicons name="notifications-outline" size={20} color={colors.primary} />
              <Text style={styles.bannerText}>
                Turn on dose reminders to get notified on time.
              </Text>
              <Button
                title="Enable"
                size="sm"
                fullWidth={false}
                onPress={() => router.push('/modals/notification-permission')}
              />
            </View>
          </Card>
        ) : null}

        {isFutureDate ? (
          <Card style={styles.futureBanner}>
            <View style={styles.bannerRow}>
              <Ionicons name="eye-outline" size={18} color={colors.textSecondary} />
              <Text style={styles.futureText}>
                Future schedule preview — doses can be logged on or after their scheduled date.
              </Text>
            </View>
          </Card>
        ) : null}

        <Card elevated style={styles.progressCard}>
          <ProgressRing
            progress={progress}
            size={96}
            strokeWidth={9}
            color={progress === 1 && totalCount > 0 ? colors.success : colors.primary}
            label={`${takenCount}/${totalCount}`}
            sublabel="taken"
          />
          <View style={styles.progressInfo}>
            <Text style={styles.progressTitle}>
              {totalCount === 0
                ? 'No doses scheduled'
                : takenCount === totalCount
                  ? 'All doses completed!'
                  : `${takenCount} of ${totalCount} doses taken`}
            </Text>
            <View style={styles.streakPill}>
              <Ionicons name="flame" size={15} color={colors.warning} />
              <Text style={styles.streakText}>
                {streak} {streak === 1 ? 'day' : 'days'} streak
              </Text>
            </View>
          </View>
        </Card>

        {!isFutureDate && dueDoses.length >= 2 ? (
          <Button
            title={`Take all due (${dueDoses.length})`}
            leftIcon={<Ionicons name="checkmark-done" size={18} color={colors.white} />}
            onPress={() => {
              void handleTakeAllDue();
            }}
            style={styles.takeAllBtn}
          />
        ) : null}

        {loading && !initialized ? (
          <View style={styles.skeletons}>
            <LoadingSkeleton height={92} borderRadius={radius.lg} />
            <LoadingSkeleton height={92} borderRadius={radius.lg} />
          </View>
        ) : groups.length === 0 ? (
          <EmptyState
            icon="today-outline"
            title="Nothing scheduled"
            description="Add a medicine in the Medicines tab to build your daily timeline."
            actionLabel="Go to Medicines"
            onAction={() => router.push('/(tabs)/medicines')}
          />
        ) : (
          groups.map((group) => (
            <View key={group.title} style={styles.groupBlock}>
              <SectionHeader title={group.title} />
              <View style={styles.groupList}>
                {group.items.map((dose) => (
                  <DoseCard
                    key={dose.id}
                    dose={dose}
                    isFutureDate={isFutureDate}
                    isFocused={params.focusDose === dose.id}
                    onMarkTaken={() => {
                      void handleMarkTaken(dose);
                    }}
                    onOpenMenu={() => setMenuDose(dose)}
                  />
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Secondary Action Menu */}
      <BottomSheet
        visible={Boolean(menuDose)}
        onClose={() => setMenuDose(null)}
        title={menuDose ? `${menuDose.medicine.name} · ${menuDose.scheduledTime}` : 'Dose Actions'}
      >
        {menuDose ? (
          <View style={styles.sheetActions}>
            <Button
              title="Take at Custom Time"
              variant="secondary"
              leftIcon={<Ionicons name="time-outline" size={18} color={colors.textPrimary} />}
              onPress={() => {
                const target = menuDose;
                setMenuDose(null);
                setCustomTimeValue(new Date());
                setCustomTimeDose(target);
              }}
            />
            {menuDose.status !== 'skipped' ? (
              <Button
                title="Skip Dose"
                variant="secondary"
                leftIcon={
                  <Ionicons name="close-circle-outline" size={18} color={colors.textPrimary} />
                }
                onPress={() => {
                  const target = menuDose;
                  setMenuDose(null);
                  setSelectedSkipReason('Forgot');
                  setSkipDose(target);
                }}
              />
            ) : null}
            {menuDose.log ? (
              <>
                <Button
                  title={menuDose.log.note ? 'Edit Note' : 'Add Note'}
                  variant="secondary"
                  leftIcon={
                    <Ionicons name="document-text-outline" size={18} color={colors.textPrimary} />
                  }
                  onPress={() => {
                    const target = menuDose;
                    setMenuDose(null);
                    setNoteText(target.log?.note ?? '');
                    setNoteDose(target);
                  }}
                />
                <Button
                  title={`Undo ${menuDose.log.status}`}
                  variant="danger"
                  leftIcon={<Ionicons name="arrow-undo-outline" size={18} color={colors.white} />}
                  onPress={() => {
                    const target = menuDose;
                    setMenuDose(null);
                    void undoLog(target).catch((err) =>
                      setSnackbar({
                        message: err instanceof Error ? err.message : 'Failed to undo.',
                        variant: 'error',
                      })
                    );
                  }}
                />
              </>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>

      {/* Skip Reason Sheet */}
      <BottomSheet
        visible={Boolean(skipDose)}
        onClose={() => setSkipDose(null)}
        title="Skip Dose"
      >
        <View style={styles.sheetActions}>
          <Text style={styles.sheetLabel}>Reason (optional)</Text>
          <View style={styles.chipWrap}>
            {SKIP_REASONS.map((reason) => (
              <Chip
                key={reason}
                label={reason}
                selected={selectedSkipReason === reason}
                onPress={() => setSelectedSkipReason(reason)}
              />
            ))}
          </View>
          <Button
            title="Confirm Skip"
            variant="danger"
            onPress={() => {
              void handleConfirmSkip();
            }}
          />
        </View>
      </BottomSheet>

      {/* Note Sheet */}
      <BottomSheet
        visible={Boolean(noteDose)}
        onClose={() => setNoteDose(null)}
        title="Dose Note"
      >
        <View style={styles.sheetActions}>
          <Input
            placeholder="Add a note about this dose..."
            multiline
            numberOfLines={3}
            value={noteText}
            onChangeText={setNoteText}
          />
          <Button
            title="Save Note"
            onPress={() => {
              void handleSaveNote();
            }}
          />
        </View>
      </BottomSheet>

      {/* Custom Taken Time Picker */}
      {customTimeDose ? (
        Platform.OS === 'ios' ? (
          <BottomSheet
            visible
            onClose={() => setCustomTimeDose(null)}
            title="Select Taken Time"
          >
            <DateTimePicker
              value={customTimeValue}
              mode="time"
              display="spinner"
              themeVariant="dark"
              onChange={handleCustomTimeChange}
            />
            <Button
              title="Save Taken Time"
              onPress={() => {
                const target = customTimeDose;
                setCustomTimeDose(null);
                void handleMarkTaken(target, customTimeValue);
              }}
            />
          </BottomSheet>
        ) : (
          <DateTimePicker
            value={customTimeValue}
            mode="time"
            display="default"
            onChange={handleCustomTimeChange}
          />
        )
      ) : null}

      <Snackbar
        visible={Boolean(snackbar)}
        message={snackbar?.message ?? ''}
        variant={snackbar?.variant ?? 'info'}
        onDismiss={() => setSnackbar(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: spacing.xxxl,
    gap: spacing.base,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  header: {
    gap: 2,
    flex: 1,
  },
  historyBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineBanner: {
    borderColor: colors.warning,
    backgroundColor: colors.warningMuted,
  },
  countdownCard: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  greeting: {
    ...typography.caption,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  dateTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  weekStrip: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  dayPill: {
    width: 52,
    height: 66,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  dayPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dayName: {
    ...typography.label,
    fontSize: 11,
    color: colors.textSecondary,
  },
  dayNum: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  dayTextActive: {
    color: colors.white,
  },
  todayDot: {
    width: 5,
    height: 5,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  todayDotActive: {
    backgroundColor: colors.white,
  },
  permissionBanner: {
    borderColor: colors.warning,
    backgroundColor: colors.warningMuted,
  },
  permissionPrompt: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  bannerText: {
    ...typography.caption,
    color: colors.textPrimary,
    flex: 1,
  },
  futureBanner: {
    backgroundColor: colors.surface,
  },
  futureText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  progressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
  },
  progressInfo: {
    flex: 1,
    gap: spacing.sm,
  },
  progressTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: colors.warningMuted,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  streakText: {
    ...typography.label,
    color: colors.warning,
  },
  takeAllBtn: {
    marginTop: -spacing.xs,
  },
  skeletons: {
    gap: spacing.md,
  },
  groupBlock: {
    gap: spacing.xs,
  },
  groupList: {
    gap: spacing.md,
  },
  sheetActions: {
    gap: spacing.md,
  },
  sheetLabel: {
    ...typography.label,
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
