import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';

import { Button } from '@/components';
import { useAuthStore } from '@/store/useAuthStore';
import { colors, radius, spacing, typography } from '@/theme';

export function AppLockGate({ children }: { children: React.ReactNode }) {
  const appLockEnabled = useAuthStore((s) => Boolean(s.profile?.appLockEnabled));
  const isAuthenticated = useAuthStore((s) => Boolean(s.user));
  const [locked, setLocked] = useState(false);

  const authenticate = useCallback(async () => {
    if (Platform.OS === 'web') {
      setLocked(false);
      return;
    }
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      if (!hasHardware) {
        setLocked(false);
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock MediTrack',
        fallbackLabel: 'Use Passcode',
      });
      if (res.success) {
        setLocked(false);
      }
    } catch {
      // Keep locked until user retries
    }
  }, []);

  useEffect(() => {
    if (!appLockEnabled || !isAuthenticated || Platform.OS === 'web') {
      return;
    }

    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        setLocked(true);
      } else if (next === 'active' && locked) {
        void authenticate();
      }
    });

    return () => sub.remove();
  }, [appLockEnabled, authenticate, isAuthenticated, locked]);

  if (appLockEnabled && isAuthenticated && locked) {
    return (
      <View style={styles.lockScreen}>
        <View style={styles.iconCircle}>
          <Ionicons name="lock-closed" size={36} color={colors.primary} />
        </View>
        <Text style={styles.title}>MediTrack Locked</Text>
        <Text style={styles.subtitle}>
          Authenticate to view your private medicine schedule and logs.
        </Text>
        <Button
          title="Unlock with Biometrics / PIN"
          fullWidth={false}
          onPress={() => {
            void authenticate();
          }}
        />
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  lockScreen: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.base,
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: radius.full,
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
  },
});
