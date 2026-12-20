export const colors = {
  background: '#0B0F19',
  surface: '#131A2A',
  surfaceElevated: '#1B2438',
  border: '#26324A',

  primary: '#4F8CFF',
  primaryPressed: '#3A76E8',
  primaryMuted: 'rgba(79, 140, 255, 0.16)',

  success: '#22C55E',
  successMuted: 'rgba(34, 197, 94, 0.16)',

  warning: '#F59E0B',
  warningMuted: 'rgba(245, 158, 11, 0.16)',

  danger: '#EF4444',
  dangerMuted: 'rgba(239, 68, 68, 0.16)',

  textPrimary: '#F3F6FC',
  textSecondary: '#9AA6BF',
  textMuted: '#66728C',

  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(5, 8, 15, 0.72)',
} as const;

export type ColorToken = keyof typeof colors;
