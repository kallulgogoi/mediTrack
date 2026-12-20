import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Badge, Card } from '@/components';
import { colors, radius, spacing, typography } from '@/theme';
import { Medicine } from '@/types';
import { formatScheduleSummary } from '@/utils/schedule';

export interface MedicineCardProps {
  medicine: Medicine;
  onPress: () => void;
  onLongPress: () => void;
  onMenuPress: () => void;
}

export function MedicineCard({
  medicine,
  onPress,
  onLongPress,
  onMenuPress,
}: MedicineCardProps) {
  const isLowStock =
    medicine.stock != null && medicine.stock.remaining <= medicine.stock.refillThreshold;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={300}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      <Card style={[styles.card, !medicine.isActive && styles.pausedCard]}>
        <View style={styles.topRow}>
          <View style={[styles.iconBox, { backgroundColor: `${medicine.color}26` }]}>
            <View style={[styles.colorDot, { backgroundColor: medicine.color }]} />
            <Ionicons
              name={(medicine.icon as keyof typeof Ionicons.glyphMap) || 'medkit'}
              size={20}
              color={medicine.color}
            />
          </View>

          <View style={styles.infoCol}>
            <View style={styles.titleRow}>
              <Text style={styles.name} numberOfLines={1}>
                {medicine.name}
              </Text>
              <Badge
                label={medicine.isActive ? 'Active' : 'Paused'}
                variant={medicine.isActive ? 'success' : 'warning'}
              />
            </View>

            <Text style={styles.dosage}>
              {medicine.dosage} {medicine.unit} · {medicine.form} · {medicine.instructions}
            </Text>
          </View>

          <Pressable
            onPress={onMenuPress}
            hitSlop={10}
            accessibilityLabel={`Actions for ${medicine.name}`}
            style={styles.menuBtn}
          >
            <Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>

        <View style={styles.bottomRow}>
          <View style={styles.scheduleRow}>
            <Ionicons name="time-outline" size={14} color={colors.textSecondary} />
            <Text style={styles.scheduleText} numberOfLines={1}>
              {formatScheduleSummary(medicine.schedule)}
            </Text>
          </View>

          {isLowStock && medicine.stock ? (
            <View style={styles.lowStockPill}>
              <Ionicons name="alert-circle" size={13} color={colors.warning} />
              <Text style={styles.lowStockText}>
                Low stock ({medicine.stock.remaining} left)
              </Text>
            </View>
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.9,
  },
  card: {
    gap: spacing.sm,
  },
  pausedCard: {
    opacity: 0.72,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  colorDot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 7,
    height: 7,
    borderRadius: radius.full,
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
  dosage: {
    ...typography.caption,
    color: colors.textSecondary,
    textTransform: 'capitalize',
  },
  menuBtn: {
    padding: spacing.xs,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  scheduleText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  lowStockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warningMuted,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  lowStockText: {
    ...typography.label,
    fontSize: 11,
    color: colors.warning,
  },
});
