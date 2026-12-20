import React, { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ONBOARDING_KEY } from '@/app/onboarding';
import { AppLockGate } from '@/components/AppLockGate';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useAuth, useAuthListener } from '@/hooks/useAuth';
import { useMedicinesListener } from '@/hooks/useMedicines';
import { useDoseLogsListener } from '@/hooks/useTodayDoses';
import { backfillMissedDoses } from '@/services/doseLogs';
import {
  getNotificationPermissionStatus,
  handleNotificationResponse,
  syncAllNotifications,
} from '@/services/notifications';
import { useAuthStore } from '@/store/useAuthStore';
import { useDoseLogsStore } from '@/store/useDoseLogsStore';
import { useMedicinesStore } from '@/store/useMedicinesStore';
import { colors, navigationDarkTheme } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function AuthGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, initialized } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!initialized) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/(auth)/welcome');
    } else if (isAuthenticated && inAuthGroup) {
      AsyncStorage.getItem(ONBOARDING_KEY)
        .then((done) => {
          if (done) {
            router.replace('/(tabs)');
          } else {
            router.replace('/onboarding');
          }
        })
        .catch(() => router.replace('/(tabs)'));
    }
  }, [initialized, isAuthenticated, router, segments]);

  useEffect(() => {
    if (initialized) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [initialized]);

  // Handle foreground transitions + notification responses/deep links
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const navigateToDose = (date: string, doseKey: string) => {
      router.push({
        pathname: '/(tabs)',
        params: { date, focusDose: doseKey },
      });
    };

    Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (last) {
          void handleNotificationResponse(last, { onNavigateToDose: navigateToDose });
        }
      })
      .catch(() => {});

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      void handleNotificationResponse(response, { onNavigateToDose: navigateToDose });
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;

      getNotificationPermissionStatus()
        .then((status) => useDoseLogsStore.getState().setPermissionStatus(status))
        .catch(() => {});

      const { user, profile } = useAuthStore.getState();
      const { medicines, initialized: medsReady } = useMedicinesStore.getState();
      const { logs, initialized: logsReady } = useDoseLogsStore.getState();

      if (user?.uid && medsReady && logsReady) {
        backfillMissedDoses(
          user.uid,
          medicines,
          logs,
          profile?.missedAlertAfterMinutes ?? 60
        ).catch(() => {});

        syncAllNotifications({
          uid: user.uid,
          medicines,
          logs,
          settings: profile ?? undefined,
        }).catch(() => {});
      }
    });

    return () => {
      responseSub.remove();
      appStateSub.remove();
    };
  }, [router]);

  if (!initialized) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return <>{children}</>;
}

export default function RootLayout() {
  useAuthListener();
  useMedicinesListener();
  useDoseLogsListener();

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider>
          <ThemeProvider value={navigationDarkTheme}>
            <StatusBar style="light" />
            <AppLockGate>
              <AuthGate>
                <Stack
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: colors.background },
                    animation: 'fade',
                  }}
                >
                  <Stack.Screen name="(auth)" />
                  <Stack.Screen name="(tabs)" />
                  <Stack.Screen name="medicine" />
                  <Stack.Screen name="history" />
                  <Stack.Screen name="onboarding" />
                  <Stack.Screen name="modals" options={{ presentation: 'modal' }} />
                </Stack>
              </AuthGate>
            </AppLockGate>
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
