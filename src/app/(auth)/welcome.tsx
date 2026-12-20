import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { Button, Card, Screen, Snackbar } from '@/components';
import { useAuth } from '@/hooks/useAuth';
import { isFirebaseConfigured } from '@/services/firebase';
import { colors, radius, spacing, typography } from '@/theme';
import { getFriendlyAuthError } from '@/utils/firebaseErrors';

const HIGHLIGHTS: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string }[] = [
  {
    icon: 'alarm-outline',
    title: 'Smart Dose Reminders',
    subtitle: 'Stay on schedule with timely local notifications.',
  },
  {
    icon: 'checkmark-done-circle-outline',
    title: 'Exact Time Logging',
    subtitle: 'Record every taken or skipped dose with one tap.',
  },
  {
    icon: 'stats-chart-outline',
    title: 'Adherence Insights',
    subtitle: 'Track streaks, consistency, and weekly habits.',
  },
];

export default function WelcomeScreen() {
  const router = useRouter();
  const { signInAsGuest, loading } = useAuth();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGuestLogin = async () => {
    try {
      await signInAsGuest();
    } catch (err) {
      setErrorMsg(getFriendlyAuthError(err));
    }
  };

  return (
    <Screen scroll>
      <View style={styles.container}>
        <View style={styles.hero}>
          <View style={styles.logoBadge}>
            <Ionicons name="medkit" size={34} color={colors.white} />
          </View>
          <Text style={styles.title}>MediTrack</Text>
          <Text style={styles.subtitle}>
            Your personal medicine schedule, dose log, and adherence companion.
          </Text>
        </View>

        {!isFirebaseConfigured ? (
          <Card style={styles.warningCard}>
            <View style={styles.warningRow}>
              <Ionicons name="warning-outline" size={20} color={colors.warning} />
              <Text style={styles.warningText}>
                Firebase is not configured yet. Copy .env.example to .env and add your
                EXPO_PUBLIC_FIREBASE_* keys to enable authentication.
              </Text>
            </View>
          </Card>
        ) : null}

        <View style={styles.highlights}>
          {HIGHLIGHTS.map((item) => (
            <Card key={item.title} style={styles.highlightCard}>
              <View style={styles.highlightRow}>
                <View style={styles.highlightIcon}>
                  <Ionicons name={item.icon} size={22} color={colors.primary} />
                </View>
                <View style={styles.highlightText}>
                  <Text style={styles.highlightTitle}>{item.title}</Text>
                  <Text style={styles.highlightSubtitle}>{item.subtitle}</Text>
                </View>
              </View>
            </Card>
          ))}
        </View>

        <View style={styles.actions}>
          <Button
            title="Create Account"
            onPress={() => router.push('/(auth)/register')}
            disabled={loading}
          />
          <Button
            title="Sign In"
            variant="secondary"
            onPress={() => router.push('/(auth)/login')}
            disabled={loading}
          />
          <Button
            title="Continue as Guest"
            variant="ghost"
            loading={loading}
            onPress={handleGuestLogin}
          />
        </View>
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
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: spacing.xl,
    gap: spacing.xl,
  },
  hero: {
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  logoBadge: {
    width: 72,
    height: 72,
    borderRadius: radius.xl,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.base,
  },
  title: {
    ...typography.h1,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 310,
  },
  warningCard: {
    borderColor: colors.warning,
    backgroundColor: colors.warningMuted,
  },
  warningRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  warningText: {
    ...typography.caption,
    color: colors.textPrimary,
    flex: 1,
  },
  highlights: {
    gap: spacing.md,
  },
  highlightCard: {
    paddingVertical: spacing.md,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  highlightIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightText: {
    flex: 1,
  },
  highlightTitle: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  highlightSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  actions: {
    gap: spacing.md,
  },
});
