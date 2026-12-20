import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import Constants from 'expo-constants';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';

import {
  Badge,
  BottomSheet,
  Button,
  Card,
  Chip,
  Input,
  Screen,
  SectionHeader,
  Snackbar,
} from '@/components';
import { useAuth } from '@/hooks/useAuth';
import { exportAdherenceSummaryPdf, exportDoseHistoryCsv } from '@/services/exportData';
import {
  NOTIFICATION_CHANNEL_ID,
  requestNotificationPermissions,
} from '@/services/notifications';
import {
  deleteAccountAndAllData,
  updateUserSettings,
  upgradeGuestToFullAccount,
} from '@/services/userSettings';
import { useAuthStore } from '@/store/useAuthStore';
import { useDoseLogsStore } from '@/store/useDoseLogsStore';
import { useMedicinesStore } from '@/store/useMedicinesStore';
import { colors, spacing, typography } from '@/theme';
import { UserSettings } from '@/types';
import { getFriendlyAuthError } from '@/utils/firebaseErrors';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, profile, isAnonymous, signOut, loading } = useAuth();
  const setProfile = useAuthStore((s) => s.setProfile);
  const medicines = useMedicinesStore((s) => s.medicines);
  const logs = useDoseLogsStore((s) => s.logs);

  const [snackbar, setSnackbar] = useState<{
    message: string;
    variant: 'info' | 'success' | 'warning' | 'error';
  } | null>(null);

  const [upgradeVisible, setUpgradeVisible] = useState(false);
  const [upgradeName, setUpgradeName] = useState('');
  const [upgradeEmail, setUpgradeEmail] = useState('');
  const [upgradePassword, setUpgradePassword] = useState('');
  const [upgrading, setUpgrading] = useState(false);

  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  const [exporting, setExporting] = useState(false);

  const updateSetting = async <K extends keyof UserSettings>(
    key: K,
    value: UserSettings[K]
  ) => {
    if (!user?.uid || !profile) return;
    const prev = profile;
    setProfile({ ...profile, [key]: value });
    try {
      await updateUserSettings(user.uid, { [key]: value });
    } catch (err) {
      setProfile(prev);
      setSnackbar({
        message: err instanceof Error ? err.message : 'Failed to save setting.',
        variant: 'error',
      });
    }
  };

  const handleToggleAppLock = async (enabled: boolean) => {
    if (enabled && Platform.OS !== 'web') {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      if (!hasHw) {
        setSnackbar({
          message: 'Biometric/PIN hardware is not available on this device.',
          variant: 'warning',
        });
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Confirm to enable App Lock',
      });
      if (!res.success) return;
    }
    await updateSetting('appLockEnabled', enabled);
  };

  const handleTestNotification = async () => {
    if (Platform.OS === 'web') {
      setSnackbar({
        message: 'Local notifications are supported on iOS and Android devices.',
        variant: 'info',
      });
      return;
    }
    const granted = await requestNotificationPermissions();
    if (!granted) {
      setSnackbar({
        message: 'Notification permission is denied. Enable it in system settings.',
        variant: 'warning',
      });
      return;
    }
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'MediTrack Test Reminder',
        body: 'Your medicine reminders are working properly!',
        sound: profile?.soundEnabled ?? true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 2,
        channelId: Platform.OS === 'android' ? NOTIFICATION_CHANNEL_ID : undefined,
      },
    });
    setSnackbar({ message: 'Test notification scheduled (2 seconds).', variant: 'success' });
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await exportDoseHistoryCsv(logs);
    } catch (err) {
      setSnackbar({
        message: err instanceof Error ? err.message : 'CSV export failed.',
        variant: 'error',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const taken = logs.filter((l) => l.status === 'taken').length;
      const missed = logs.filter((l) => l.status === 'missed').length;
      const pct = taken + missed > 0 ? Math.round((taken / (taken + missed)) * 100) : 0;
      await exportAdherenceSummaryPdf(profile, medicines, logs, pct);
    } catch (err) {
      setSnackbar({
        message: err instanceof Error ? err.message : 'PDF export failed.',
        variant: 'error',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleUpgradeGuest = async () => {
    setUpgrading(true);
    try {
      const nextProfile = await upgradeGuestToFullAccount(
        upgradeEmail,
        upgradePassword,
        upgradeName || 'MediTrack User'
      );
      setProfile(nextProfile);
      setUpgradeVisible(false);
      setSnackbar({ message: 'Account upgraded! Your data is now synced.', variant: 'success' });
    } catch (err) {
      setSnackbar({ message: getFriendlyAuthError(err), variant: 'error' });
    } finally {
      setUpgrading(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await deleteAccountAndAllData(deletePassword);
      setDeleteVisible(false);
    } catch (err) {
      setSnackbar({ message: getFriendlyAuthError(err), variant: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <Screen edges={['top']} padded={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SectionHeader title="Settings" subtitle="Account, reminders, security & export" />

        <Card style={styles.sectionCard}>
          <View style={styles.accountRow}>
            <View style={styles.flex1}>
              <Text style={styles.displayName}>
                {profile?.displayName ?? (isAnonymous ? 'Guest' : 'MediTrack User')}
              </Text>
              <Text style={styles.email}>{user?.email ?? 'Anonymous guest session'}</Text>
            </View>
            <Badge
              label={isAnonymous ? 'Guest' : 'Verified'}
              variant={isAnonymous ? 'warning' : 'success'}
            />
          </View>

          {isAnonymous ? (
            <Button
              title="Upgrade Guest to Full Account"
              size="sm"
              onPress={() => setUpgradeVisible(true)}
            />
          ) : null}
        </Card>

        <SectionHeader title="Notifications" />
        <Card style={styles.sectionCard}>
          <Text style={styles.settingLabel}>REMINDER LEAD TIME</Text>
          <View style={styles.chipRow}>
            {[0, 5, 10, 15, 30].map((min) => (
              <Chip
                key={min}
                label={min === 0 ? 'At time' : `${min}m before`}
                selected={(profile?.reminderLeadMinutes ?? 10) === min}
                onPress={() => void updateSetting('reminderLeadMinutes', min)}
              />
            ))}
          </View>

          <Text style={styles.settingLabel}>MISSED ALERT DELAY</Text>
          <View style={styles.chipRow}>
            {[15, 30, 60].map((min) => (
              <Chip
                key={min}
                label={`${min} min`}
                selected={(profile?.missedAlertAfterMinutes ?? 30) === min}
                onPress={() => void updateSetting('missedAlertAfterMinutes', min)}
              />
            ))}
          </View>

          <Text style={styles.settingLabel}>SNOOZE DURATION</Text>
          <View style={styles.chipRow}>
            {[5, 10, 15].map((min) => (
              <Chip
                key={min}
                label={`${min} min`}
                selected={(profile?.snoozeMinutes ?? 10) === min}
                onPress={() => void updateSetting('snoozeMinutes', min)}
              />
            ))}
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchText}>Sound & Vibration</Text>
            <Switch
              value={profile?.soundEnabled ?? true}
              onValueChange={(v) => void updateSetting('soundEnabled', v)}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.white}
            />
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchText}>Quiet Hours (10 PM – 7 AM)</Text>
            <Switch
              value={Boolean(profile?.quietHoursEnabled)}
              onValueChange={(v) => void updateSetting('quietHoursEnabled', v)}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.white}
            />
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchText}>Weekly Sunday Summary</Text>
            <Switch
              value={Boolean(profile?.weeklySummaryEnabled)}
              onValueChange={(v) => void updateSetting('weeklySummaryEnabled', v)}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.white}
            />
          </View>

          <Button
            title="Send Test Notification"
            variant="secondary"
            size="sm"
            onPress={() => void handleTestNotification()}
          />
        </Card>

        <SectionHeader title="Preferences & Security" />
        <Card style={styles.sectionCard}>
          <Text style={styles.settingLabel}>UNDO DELETE WINDOW</Text>
          <View style={styles.chipRow}>
            {([5, 10, 15] as const).map((sec) => (
              <Chip
                key={sec}
                label={`${sec}s`}
                selected={(profile?.undoWindowSeconds ?? 10) === sec}
                onPress={() => void updateSetting('undoWindowSeconds', sec)}
              />
            ))}
          </View>

          <Text style={styles.settingLabel}>TIME FORMAT</Text>
          <View style={styles.chipRow}>
            <Chip
              label="12-hour"
              selected={(profile?.timeFormat ?? '12h') === '12h'}
              onPress={() => void updateSetting('timeFormat', '12h')}
            />
            <Chip
              label="24-hour"
              selected={profile?.timeFormat === '24h'}
              onPress={() => void updateSetting('timeFormat', '24h')}
            />
          </View>

          <Text style={styles.settingLabel}>WEEK STARTS ON</Text>
          <View style={styles.chipRow}>
            <Chip
              label="Monday"
              selected={(profile?.weekStartsOn ?? 1) === 1}
              onPress={() => void updateSetting('weekStartsOn', 1)}
            />
            <Chip
              label="Sunday"
              selected={profile?.weekStartsOn === 0}
              onPress={() => void updateSetting('weekStartsOn', 0)}
            />
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchText}>App Lock (Biometrics / PIN)</Text>
            <Switch
              value={Boolean(profile?.appLockEnabled)}
              onValueChange={(v) => void handleToggleAppLock(v)}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.white}
            />
          </View>
        </Card>

        <SectionHeader title="Export & Data" />
        <Card style={styles.sectionCard}>
          <Button
            title="Export Dose History (CSV)"
            variant="secondary"
            loading={exporting}
            onPress={() => void handleExportCsv()}
          />
          <Button
            title="Export Doctor Summary (PDF)"
            variant="secondary"
            loading={exporting}
            onPress={() => void handleExportPdf()}
          />
          <Button
            title="View Onboarding Tour"
            variant="ghost"
            size="sm"
            onPress={() => router.push('/onboarding')}
          />
        </Card>

        <SectionHeader title="About & Account" />
        <Card style={styles.sectionCard}>
          <Text style={styles.aboutText}>
            MediTrack v{appVersion} · Your health data is stored privately under your own
            Firebase account and protected by strict user-scoped security rules.
          </Text>
          <Button
            title="Sign Out"
            variant="secondary"
            loading={loading}
            onPress={() => {
              void signOut();
            }}
          />
          <Button
            title="Delete Account & All Data"
            variant="danger"
            onPress={() => setDeleteVisible(true)}
          />
        </Card>
      </ScrollView>

      {/* Upgrade Guest Modal */}
      <BottomSheet
        visible={upgradeVisible}
        onClose={() => setUpgradeVisible(false)}
        title="Upgrade Guest Account"
      >
        <View style={styles.modalBody}>
          <Input
            label="Full Name"
            placeholder="Alex Morgan"
            value={upgradeName}
            onChangeText={setUpgradeName}
          />
          <Input
            label="Email"
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            value={upgradeEmail}
            onChangeText={setUpgradeEmail}
          />
          <Input
            label="Password"
            placeholder="At least 6 characters"
            isPassword
            value={upgradePassword}
            onChangeText={setUpgradePassword}
          />
          <Button
            title="Link Email & Save Data"
            loading={upgrading}
            onPress={() => void handleUpgradeGuest()}
          />
        </View>
      </BottomSheet>

      {/* Delete Account Modal */}
      <BottomSheet
        visible={deleteVisible}
        onClose={() => setDeleteVisible(false)}
        title="Delete Account & All Data"
        variant="dialog"
      >
        <View style={styles.modalBody}>
          <Text style={styles.deleteWarning}>
            This permanently deletes your profile, all medicines, and all dose history. This
            cannot be undone.
          </Text>
          {!isAnonymous ? (
            <Input
              label="Confirm Password"
              placeholder="Enter your current password"
              isPassword
              value={deletePassword}
              onChangeText={setDeletePassword}
            />
          ) : null}
          <Button
            title="Permanently Delete"
            variant="danger"
            loading={deleting}
            onPress={() => void handleDeleteAccount()}
          />
        </View>
      </BottomSheet>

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
  sectionCard: {
    gap: spacing.md,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  flex1: {
    flex: 1,
  },
  displayName: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  email: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  settingLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchText: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
  },
  aboutText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  modalBody: {
    gap: spacing.md,
  },
  deleteWarning: {
    ...typography.body,
    color: colors.textSecondary,
  },
});
