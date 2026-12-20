import React, { useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { Button, Screen } from '@/components';
import { colors, radius, spacing, typography } from '@/theme';

export const ONBOARDING_KEY = '@meditrack/onboarding_done';
const { width: SCREEN_WIDTH } = Dimensions.get('window');

const SLIDES: {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
}[] = [
  {
    key: '1',
    icon: 'alarm-outline',
    title: 'Never Miss a Dose',
    description:
      'Get timely local reminders before and at your scheduled dose time, with gentle follow-ups if unmarked.',
  },
  {
    key: '2',
    icon: 'checkmark-done-circle-outline',
    title: 'One-Tap Dose Logging',
    description:
      'Record exact taken times, track late or early habits, manage refills, and undo accidental taps.',
  },
  {
    key: '3',
    icon: 'stats-chart-outline',
    title: 'Clear Adherence Insights',
    description:
      'Spot weekly patterns, monitor streaks, and export PDF/CSV reports for your doctor visits.',
  },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const listRef = useRef<FlatList>(null);
  const [index, setIndex] = useState(0);

  const completeOnboarding = async (goToFirstMed = false) => {
    await AsyncStorage.setItem(ONBOARDING_KEY, '1');
    if (goToFirstMed) {
      router.replace('/medicine/form');
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const nextIdx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    if (nextIdx !== index) setIndex(nextIdx);
  };

  return (
    <Screen padded={false}>
      <FlatList
        ref={listRef}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleScroll}
        keyExtractor={(item) => item.key}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width: SCREEN_WIDTH }]}>
            <View style={styles.iconCircle}>
              <Ionicons name={item.icon} size={46} color={colors.primary} />
            </View>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.description}>{item.description}</Text>
          </View>
        )}
      />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <View
              key={s.key}
              style={[styles.dot, i === index && styles.dotActive]}
            />
          ))}
        </View>

        {index < SLIDES.length - 1 ? (
          <View style={styles.btnRow}>
            <Button
              title="Skip"
              variant="ghost"
              fullWidth={false}
              onPress={() => {
                void completeOnboarding(false);
              }}
            />
            <Button
              title="Next"
              fullWidth={false}
              onPress={() => {
                listRef.current?.scrollToIndex({ index: index + 1, animated: true });
              }}
            />
          </View>
        ) : (
          <View style={styles.finalActions}>
            <Button
              title="Add My First Medicine"
              onPress={() => {
                void completeOnboarding(true);
              }}
            />
            <Button
              title="Go to Dashboard"
              variant="secondary"
              onPress={() => {
                void completeOnboarding(false);
              }}
            />
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  slide: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.base,
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: radius.full,
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  title: {
    ...typography.h1,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  description: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 320,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.border,
  },
  dotActive: {
    width: 24,
    backgroundColor: colors.primary,
  },
  btnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  finalActions: {
    gap: spacing.sm,
  },
});
