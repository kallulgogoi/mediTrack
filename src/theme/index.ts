import { DarkTheme } from 'expo-router';

import { colors } from './colors';
import { shadows } from './shadows';
import { radius, spacing } from './spacing';
import { typography } from './typography';

export const theme = {
  colors,
  spacing,
  radius,
  typography,
  shadows,
} as const;

export const navigationDarkTheme: typeof DarkTheme = {
  ...DarkTheme,
  dark: true,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.textPrimary,
    border: colors.border,
    notification: colors.danger,
  },
};

export { colors, radius, shadows, spacing, typography };
