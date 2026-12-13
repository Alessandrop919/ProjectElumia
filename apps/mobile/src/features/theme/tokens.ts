import type { ProfileResponse } from '@elumia/api-client';

export type ThemeMode = ProfileResponse['theme_mode'];
export type AccentColor = ProfileResponse['accent_color'];
export type ResolvedColorScheme = 'light' | 'dark';

export const DEFAULT_THEME_MODE: ThemeMode = 'system';
export const DEFAULT_ACCENT_COLOR: AccentColor = 'indigo';

export interface ThemeModeOption {
  id: ThemeMode;
  label: string;
}

export const THEME_MODES: readonly ThemeModeOption[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
] as const;

export interface AccentPresetMeta {
  id: AccentColor;
  label: string;
}

export const ACCENT_COLOR_PRESETS: readonly AccentPresetMeta[] = [
  { id: 'indigo', label: 'Indigo' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'ocean', label: 'Ocean' },
  { id: 'amber', label: 'Amber' },
  { id: 'rose', label: 'Rose' },
  { id: 'violet', label: 'Violet' },
] as const;

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  borderSubtle: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  danger: string;
  onDanger: string;
  dangerBg: string;
  dangerBorder: string;
  dangerText: string;
  successBg: string;
  successBorder: string;
  successText: string;
  primary: string;
  onPrimary: string;
  accentText: string;
  accentSoftBg: string;
  accentSoftText: string;
}

type BaseSurfaceTokens = Omit<
  ThemeColors,
  'primary' | 'onPrimary' | 'accentText' | 'accentSoftBg' | 'accentSoftText'
>;

type AccentTokenSet = Pick<
  ThemeColors,
  'primary' | 'onPrimary' | 'accentText' | 'accentSoftBg' | 'accentSoftText'
>;

const BASE_SURFACES: Record<ResolvedColorScheme, BaseSurfaceTokens> = {
  light: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceMuted: '#F1F5F9',
    border: '#CBD5E1',
    borderSubtle: '#E2E8F0',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    danger: '#DC2626',
    onDanger: '#FFFFFF',
    dangerBg: '#FEF2F2',
    dangerBorder: '#FECACA',
    dangerText: '#991B1B',
    successBg: '#F0FDF4',
    successBorder: '#BBF7D0',
    successText: '#166534',
  },
  dark: {
    background: '#0B1120',
    surface: '#111827',
    surfaceMuted: '#1E293B',
    border: '#334155',
    borderSubtle: '#1E293B',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    danger: '#F87171',
    onDanger: '#0B1120',
    dangerBg: '#450A0A',
    dangerBorder: '#7F1D1D',
    dangerText: '#FECACA',
    successBg: '#052E16',
    successBorder: '#14532D',
    successText: '#BBF7D0',
  },
};

const ACCENT_PALETTES: Record<AccentColor, Record<ResolvedColorScheme, AccentTokenSet>> = {
  indigo: {
    light: {
      primary: '#4338CA',
      onPrimary: '#FFFFFF',
      accentText: '#4338CA',
      accentSoftBg: '#EEF2FF',
      accentSoftText: '#312E81',
    },
    dark: {
      primary: '#818CF8',
      onPrimary: '#0B1120',
      accentText: '#A5B4FC',
      accentSoftBg: '#1E1B4B',
      accentSoftText: '#E0E7FF',
    },
  },
  emerald: {
    light: {
      primary: '#047857',
      onPrimary: '#FFFFFF',
      accentText: '#047857',
      accentSoftBg: '#ECFDF5',
      accentSoftText: '#064E3B',
    },
    dark: {
      primary: '#34D399',
      onPrimary: '#052E16',
      accentText: '#6EE7B7',
      accentSoftBg: '#064E3B',
      accentSoftText: '#D1FAE5',
    },
  },
  ocean: {
    light: {
      primary: '#0369A1',
      onPrimary: '#FFFFFF',
      accentText: '#0369A1',
      accentSoftBg: '#F0F9FF',
      accentSoftText: '#0C4A6E',
    },
    dark: {
      primary: '#38BDF8',
      onPrimary: '#082F49',
      accentText: '#7DD3FC',
      accentSoftBg: '#0C4A6E',
      accentSoftText: '#E0F2FE',
    },
  },
  amber: {
    light: {
      primary: '#B45309',
      onPrimary: '#FFFFFF',
      accentText: '#92400E',
      accentSoftBg: '#FFFBEB',
      accentSoftText: '#78350F',
    },
    dark: {
      primary: '#FBBF24',
      onPrimary: '#1C1917',
      accentText: '#FCD34D',
      accentSoftBg: '#451A03',
      accentSoftText: '#FEF3C7',
    },
  },
  rose: {
    light: {
      primary: '#BE123C',
      onPrimary: '#FFFFFF',
      accentText: '#BE123C',
      accentSoftBg: '#FFF1F2',
      accentSoftText: '#881337',
    },
    dark: {
      primary: '#FB7185',
      onPrimary: '#1F0812',
      accentText: '#FDA4AF',
      accentSoftBg: '#4C0519',
      accentSoftText: '#FFE4E6',
    },
  },
  violet: {
    light: {
      primary: '#6D28D9',
      onPrimary: '#FFFFFF',
      accentText: '#6D28D9',
      accentSoftBg: '#F5F3FF',
      accentSoftText: '#4C1D95',
    },
    dark: {
      primary: '#A78BFA',
      onPrimary: '#170D2E',
      accentText: '#C4B5FD',
      accentSoftBg: '#2E1065',
      accentSoftText: '#EDE9FE',
    },
  },
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function isAccentColor(value: unknown): value is AccentColor {
  return typeof value === 'string' && value in ACCENT_PALETTES;
}

export function resolveThemeColors(
  resolvedScheme: ResolvedColorScheme,
  accentColor: AccentColor,
): ThemeColors {
  const safeAccent = isAccentColor(accentColor) ? accentColor : DEFAULT_ACCENT_COLOR;
  return {
    ...BASE_SURFACES[resolvedScheme],
    ...ACCENT_PALETTES[safeAccent][resolvedScheme],
  };
}
