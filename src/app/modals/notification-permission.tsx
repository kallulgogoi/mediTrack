import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { Button, Card, Screen } from '@/components';
import {
  getNotificationPermissionStatus,
  requestNotificationPermissions,
} from '@/services/notifications';
import { useDoseLogsStore } from '@/store/useDoseLogsStore';
import { colors, radius, spacing, typography } from '@/theme';

export default function NotificationPermissionModal() {
  const router = useRouter();
  const setPermissionStatus = useDoseLogsStore((s) => s.setPermissionStatus);
  const [requesting, setRequesting] = useState(false);

  const handleEnable = async () => {
    setRequesting(true);
    try {
      await requestNotificationPermissions();
      const status = await getNotificationPermissionStatus();
      setPermissionStatus(status);
      router.back();
    } finally {
      setRequesting(false);
    }
  };

  return (
    <Screen>
      <View style={styles.container}>
        <View style={styles.iconCircle}>
          <Ionicons name="notifications" size={38} color={colors.primary} />
        </View>

        <Text style={styles.title}>Never Miss a Dose</Text>
        <Text style={styles.subtitle}>
          MediTrack sends local reminders on your device so you stay on track — even offline.
        </Text>

        <Card style={styles.card}>
          <View style={styles.bullet}>
            <Ionicons name="alarm-outline" size={20} color={colors.primary} />
            <Text style={styles.bulletText}>
              Timely alerts at your scheduled dose time (plus optional early reminders).
            </Text>
          </View>
          <View style={styles.bullet}>
            <Ionicons name="checkmark-done-outline" size={20} color={colors.success} />
            <Text style={styles.bulletText}>
              Mark doses Taken or Snooze right from the notification banner.
            </Text>
          </View>
          <View style={styles.bullet}>
            <Ionicons name="alert-circle-outline" size={20} color={colors.warning} />
            <Text style={styles.bulletText}>
              Gentle follow-up reminders if a dose is still unmarked.
            </Text>
          </View>
        </Card>

        <View style={styles.actions}>
          <Button
            title="Enable Reminders"
            onPress={() => {
              void handleEnable();
            }}
            loading={requesting}
          />
          <Button
            title="Not Now"
            variant="ghost"
            onPress={() => router.back()}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: radius.full,
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.h1,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 320,
  },
  card: {
    width: '100%',
    gap: spacing.md,
  },
  bullet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  bulletText: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
  },
  actions: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});
