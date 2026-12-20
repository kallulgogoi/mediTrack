import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, shadows, spacing, typography } from '@/theme';

export type SnackbarVariant = 'info' | 'success' | 'warning' | 'error';

export interface SnackbarProps {
  visible: boolean;
  message: string;
  variant?: SnackbarVariant;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  showCountdown?: boolean;
}

function SnackbarContent({
  message,
  variant = 'info',
  durationMs = 5000,
  actionLabel,
  onAction,
  onDismiss,
  showCountdown = false,
}: Omit<SnackbarProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(1);
  const [secondsLeft, setSecondsLeft] = useState(() => Math.ceil(durationMs / 1000));

  useEffect(() => {
    progress.value = 1;
    progress.value = withTiming(0, {
      duration: durationMs,
      easing: Easing.linear,
    });

    const interval = setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    const timeout = setTimeout(() => {
      onDismiss();
    }, durationMs);

    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [durationMs, onDismiss, progress]);

  const barAnimatedStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));

  const accentColor = variantColors[variant];

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(insets.bottom, spacing.base) + spacing.sm }]}
    >
      <View style={[styles.container, { borderLeftColor: accentColor }]}>
        <View style={styles.row}>
          <Text style={styles.message} numberOfLines={2}>
            {message}
          </Text>
          {showCountdown ? <Text style={styles.countdown}>{secondsLeft}s</Text> : null}
          {actionLabel && onAction ? (
            <Pressable
              onPress={() => {
                onAction();
                onDismiss();
              }}
              hitSlop={8}
              style={styles.actionButton}
            >
              <Text style={[styles.actionText, { color: accentColor }]}>{actionLabel}</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.track}>
          <Animated.View
            style={[styles.bar, { backgroundColor: accentColor }, barAnimatedStyle]}
          />
        </View>
      </View>
    </View>
  );
}

export function Snackbar({ visible, ...rest }: SnackbarProps) {
  if (!visible) return null;
  return <SnackbarContent key={`${rest.message}-${rest.durationMs ?? 5000}`} {...rest} />;
}

const variantColors: Record<SnackbarVariant, string> = {
  info: colors.primary,
  success: colors.success,
  warning: colors.warning,
  error: colors.danger,
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: spacing.base,
    right: spacing.base,
    zIndex: 999,
  },
  container: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    overflow: 'hidden',
    ...shadows.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  message: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
  },
  countdown: {
    ...typography.caption,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  actionButton: {
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  actionText: {
    ...typography.button,
    fontSize: 13,
    letterSpacing: 0.5,
  },
  track: {
    height: 3,
    backgroundColor: colors.surface,
    width: '100%',
  },
  bar: {
    height: 3,
  },
});
