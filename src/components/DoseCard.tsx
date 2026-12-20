import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Badge, Button, Card } from '@/components';
import {
  ComputedDoseStatus,
  DoseItem,
  extractDateFromLog,
  formatDelayLabel,
} from '@/services/doseEngine';
import { colors, radius, spacing, typography } from '@/theme';
import { formatTime12h } from '@/utils/schedule';

export interface DoseCardProps {
  dose: DoseItem;
  isFutureDate: boolean;
  isFocused?: boolean;
  onMarkTaken: () => void;
  onOpenMenu: () => void;
}

const STATUS_BADGE: Record<
  ComputedDoseStatus,
  { label: string; variant: 'neutral' | 'primary' | 'success' | 'danger' | 'warning' }
> = {
  upcoming: { label: 'Upcoming', variant: 'neutral' },
  due: { label: 'Due now', variant: 'primary' },
  taken: { label: 'Taken', variant: 'success' },
  missed: { label: 'Missed', variant: 'danger' },
  skipped: { label: 'Skipped', variant: 'neutral' },
};

export function DoseCard({
  dose,
  isFutureDate,
  isFocused = false,
  onMarkTaken,
  onOpenMenu,
}: DoseCardProps) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handleTakenPress = () => {
    scale.set(
      withSequence(
        withTiming(0.97, { duration: 90 }),
        withTiming(1.02, { duration: 110 }),
        withTiming(1, { duration: 100 })
      )
    );
    onMarkTaken();
  };

  const badge = STATUS_BADGE[dose.status];
  const takenDate = dose.log ? extractDateFromLog(dose.log) : null;
  const takenSubtitle =
    dose.status === 'taken' && takenDate
      ? `Taken at ${format(takenDate, 'h:mm a')}, ${formatDelayLabel(dose.log?.delayMinutes)}`
      : null;

  const canMarkTaken =
    !isFutureDate && (dose.status === 'due' || dose.status === 'upcoming' || dose.status === 'missed');

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onLongPress={isFutureDate ? undefined : onOpenMenu}
        delayLongPress={280}
      >
        <Card
          style={[
            styles.card,
            dose.status === 'due' && styles.dueCard,
            dose.status === 'taken' && styles.takenCard,
            dose.status === 'missed' && styles.missedCard,
            isFocused && styles.focusedCard,
          ]}
        >
          <View style={styles.topRow}>
            <View style={[styles.iconBox, { backgroundColor: `${dose.medicine.color}24` }]}>
              <Ionicons
                name={(dose.medicine.icon as keyof typeof Ionicons.glyphMap) || 'medkit'}
                size={20}
                color={dose.medicine.color}
              />
            </View>

            <View style={styles.infoCol}>
              <View style={styles.titleRow}>
                <Text style={styles.name} numberOfLines={1}>
                  {dose.medicine.name}
                </Text>
                <Badge label={badge.label} variant={badge.variant} />
              </View>

              <Text style={styles.meta}>
                {dose.medicine.dosage} {dose.medicine.unit} · {formatTime12h(dose.scheduledTime)} ·{' '}
                {dose.medicine.instructions}
              </Text>
            </View>

            {!isFutureDate ? (
              <Pressable
                onPress={onOpenMenu}
                hitSlop={10}
                accessibilityLabel={`More actions for ${dose.medicine.name}`}
                style={styles.menuBtn}
              >
                <Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          {takenSubtitle ? (
            <View style={styles.statusDetailRow}>
              <Ionicons name="checkmark-circle" size={15} color={colors.success} />
              <Text style={[styles.statusDetailText, { color: colors.success }]}>
                {takenSubtitle}
              </Text>
            </View>
          ) : null}

          {dose.status === 'skipped' ? (
            <View style={styles.statusDetailRow}>
              <Ionicons name="close-circle-outline" size={15} color={colors.textSecondary} />
              <Text style={styles.statusDetailText}>
                Skipped{dose.log?.skipReason ? ` · ${dose.log.skipReason}` : ''}
              </Text>
            </View>
          ) : null}

          {dose.log?.note ? (
            <Text style={styles.noteText} numberOfLines={2}>
              Note: {dose.log.note}
            </Text>
          ) : null}

          {canMarkTaken ? (
            <Button
              title="Mark as Taken"
              size="sm"
              variant={dose.status === 'due' ? 'primary' : 'secondary'}
              leftIcon={<Ionicons name="checkmark" size={16} color={colors.white} />}
              onPress={handleTakenPress}
              style={styles.takeButton}
            />
          ) : null}
        </Card>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  dueCard: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceElevated,
  },
  takenCard: {
    borderColor: 'rgba(34, 197, 94, 0.4)',
  },
  missedCard: {
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  focusedCard: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  name: {
    ...typography.subtitle,
    color: colors.textPrimary,
    flex: 1,
  },
  meta: {
    ...typography.caption,
    color: colors.textSecondary,
    textTransform: 'capitalize',
  },
  menuBtn: {
    padding: spacing.xs,
  },
  statusDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingTop: 2,
  },
  statusDetailText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  noteText: {
    ...typography.caption,
    color: colors.textMuted,
    fontStyle: 'italic',
  },
  takeButton: {
    marginTop: spacing.xs,
  },
});
