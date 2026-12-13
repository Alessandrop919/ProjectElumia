import type { ProfileResponse } from '@elumia/api-client';
import type { TextStyle } from 'react-native';

export type ThemeMode = ProfileResponse['theme_mode'];
export type DarkThemeId = ProfileResponse['dark_theme'];
export type LightThemeId = ProfileResponse['light_theme'];
export type SpaceThemeId = DarkThemeId | LightThemeId;
export type ResolvedColorScheme = 'light' | 'dark';

export const DEFAULT_THEME_MODE: ThemeMode = 'system';
export const DEFAULT_DARK_THEME: DarkThemeId = 'umbra';
export const DEFAULT_LIGHT_THEME: LightThemeId = 'aphelion';

export interface ThemeModeOption {
  id: ThemeMode;
  label: string;
}

export const THEME_MODES: readonly ThemeModeOption[] = [
  { id: 'system', label: 'System' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
] as const;

export interface BasePaletteTokens {
  void: string;
  surface: string;
  elevated: string;
  recessed: string;
  hairline: string;
  borderStrong: string;
  brandAmber: string;
  accentPrimary: string;
  accentSecondary: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  inkOnAmber: string;
}

export interface ThemeColors extends BasePaletteTokens {
  brandAmberTint: string;
  brandAmberGlow: string;
  accentPrimaryTint: string;
  accentSecondaryTint: string;
  dotMatrix: string;
  warn: string;
  warnTint: string;
  danger: string;
  onDanger: string;
  dangerTint: string;
  dangerBorder: string;
  dangerText: string;
}

export interface SpaceThemeMeta<T extends SpaceThemeId = SpaceThemeId> {
  id: T;
  scheme: ResolvedColorScheme;
  name: string;
  reference: string;
  colors: ThemeColors;
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  const parsed = Number.parseInt(normalized, 16);
  const r = (parsed >> 16) & 255;
  const g = (parsed >> 8) & 255;
  const b = parsed & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function deriveThemeColors(
  scheme: ResolvedColorScheme,
  base: BasePaletteTokens,
): ThemeColors {
  const isDark = scheme === 'dark';
  const warn = isDark ? '#F59E0B' : '#B45309';
  const danger = isDark ? '#F87171' : '#DC2626';

  return {
    ...base,
    brandAmberTint: hexToRgba(base.brandAmber, isDark ? 0.11 : 0.1),
    brandAmberGlow: hexToRgba(base.brandAmber, isDark ? 0.28 : 0.22),
    accentPrimaryTint: hexToRgba(base.accentPrimary, 0.09),
    accentSecondaryTint: hexToRgba(base.accentSecondary, 0.09),
    dotMatrix: isDark
      ? hexToRgba(base.inkSecondary, 0.135)
      : hexToRgba(base.inkPrimary, 0.09),
    warn,
    warnTint: hexToRgba(warn, isDark ? 0.11 : 0.1),
    danger,
    onDanger: isDark ? '#0C0C0E' : '#FFFFFF',
    dangerTint: hexToRgba(danger, isDark ? 0.11 : 0.1),
    dangerBorder: hexToRgba(danger, isDark ? 0.42 : 0.35),
    dangerText: isDark ? '#FCA5A5' : '#B91C1C',
  };
}

export const DARK_THEMES: readonly SpaceThemeMeta<DarkThemeId>[] = [
  {
    id: 'umbra',
    scheme: 'dark',
    name: 'Umbra',
    reference: 'Lunar Eclipse Shadow · Neutral Graphite',
    colors: deriveThemeColors('dark', {
      void: '#121214',
      surface: '#1A1A1E',
      elevated: '#232328',
      recessed: '#0C0C0E',
      hairline: '#2C2C32',
      borderStrong: '#40404A',
      brandAmber: '#F5B841',
      accentPrimary: '#F5B841',
      accentSecondary: '#93A8C4',
      inkPrimary: '#ECECEE',
      inkSecondary: '#9C9CA6',
      inkMuted: '#686873',
      inkOnAmber: '#141008',
    }),
  },
  {
    id: 'betelgeuse',
    scheme: 'dark',
    name: 'Betelgeuse',
    reference: 'Orion Red Supergiant · Infrared',
    colors: deriveThemeColors('dark', {
      void: '#0E0A09',
      surface: '#17110F',
      elevated: '#211815',
      recessed: '#090605',
      hairline: '#2F221E',
      borderStrong: '#4A352E',
      brandAmber: '#F5B841',
      accentPrimary: '#F06A42',
      accentSecondary: '#E8B25D',
      inkPrimary: '#F5ECE6',
      inkSecondary: '#A8958B',
      inkMuted: '#6E5D55',
      inkOnAmber: '#170905',
    }),
  },
  {
    id: 'cassiopeia',
    scheme: 'dark',
    name: 'Cassiopeia',
    reference: 'Cas A Supernova Remnant',
    colors: deriveThemeColors('dark', {
      void: '#0A0812',
      surface: '#130F20',
      elevated: '#1C1630',
      recessed: '#06040C',
      hairline: '#282042',
      borderStrong: '#3E3266',
      brandAmber: '#F6C14D',
      accentPrimary: '#C084FC',
      accentSecondary: '#F472B6',
      inkPrimary: '#EFEBF9',
      inkSecondary: '#9A90B8',
      inkMuted: '#645B82',
      inkOnAmber: '#140D05',
    }),
  },
  {
    id: 'europa',
    scheme: 'dark',
    name: 'Europa',
    reference: 'Jovian Ice Moon · Cryo-Lineae',
    colors: deriveThemeColors('dark', {
      void: '#080E14',
      surface: '#101A24',
      elevated: '#162432',
      recessed: '#050A0E',
      hairline: '#203445',
      borderStrong: '#33516B',
      brandAmber: '#F4B942',
      accentPrimary: '#93C5FD',
      accentSecondary: '#D99B66',
      inkPrimary: '#EDF4FA',
      inkSecondary: '#8CA3B5',
      inkMuted: '#586F82',
      inkOnAmber: '#0C1219',
    }),
  },
  {
    id: 'kepler',
    scheme: 'dark',
    name: 'Kepler',
    reference: 'Habitable-Zone Transit Telemetry',
    colors: deriveThemeColors('dark', {
      void: '#070D0B',
      surface: '#0E1815',
      elevated: '#14231E',
      recessed: '#040807',
      hairline: '#1E322B',
      borderStrong: '#2E4D42',
      brandAmber: '#F5B841',
      accentPrimary: '#4ADE80',
      accentSecondary: '#A3E635',
      inkPrimary: '#E8F3EE',
      inkSecondary: '#87A397',
      inkMuted: '#546E63',
      inkOnAmber: '#0A130D',
    }),
  },
] as const;

export const LIGHT_THEMES: readonly SpaceThemeMeta<LightThemeId>[] = [
  {
    id: 'aphelion',
    scheme: 'light',
    name: 'Aphelion',
    reference: 'Solar Ephemeris · Ice Blueprint',
    colors: deriveThemeColors('light', {
      void: '#F5F7FA',
      surface: '#FFFFFF',
      elevated: '#EEF2F7',
      recessed: '#E9EFF6',
      hairline: '#D4DCE8',
      borderStrong: '#9EB0C7',
      brandAmber: '#C97A0A',
      accentPrimary: '#1D4ED8',
      accentSecondary: '#2563EB',
      inkPrimary: '#0F172A',
      inkSecondary: '#475569',
      inkMuted: '#6E7E95',
      inkOnAmber: '#FFFFFF',
    }),
  },
  {
    id: 'solstice',
    scheme: 'light',
    name: 'Solstice',
    reference: 'Solar Observatory · Warm Alabaster',
    colors: deriveThemeColors('light', {
      void: '#F7F6F2',
      surface: '#FFFFFF',
      elevated: '#EFECE5',
      recessed: '#EAE6DC',
      hairline: '#DCD6C8',
      borderStrong: '#B4AA96',
      brandAmber: '#B86E06',
      accentPrimary: '#B86E06',
      accentSecondary: '#2B4C7E',
      inkPrimary: '#191714',
      inkSecondary: '#534E46',
      inkMuted: '#7B7468',
      inkOnAmber: '#FFFFFF',
    }),
  },
  {
    id: 'lyra',
    scheme: 'light',
    name: 'Lyra',
    reference: 'Vega Starlight · Lavender Mist',
    colors: deriveThemeColors('light', {
      void: '#F5F3FA',
      surface: '#FFFFFF',
      elevated: '#ECE8F6',
      recessed: '#E7E2F3',
      hairline: '#D9D1EC',
      borderStrong: '#B2A3D6',
      brandAmber: '#B86E06',
      accentPrimary: '#7C3AED',
      accentSecondary: '#A21CAF',
      inkPrimary: '#1A1529',
      inkSecondary: '#52486E',
      inkMuted: '#7C7199',
      inkOnAmber: '#FFFFFF',
    }),
  },
  {
    id: 'aurora',
    scheme: 'light',
    name: 'Aurora',
    reference: 'Polar Ionosphere · Glacial Mint',
    colors: deriveThemeColors('light', {
      void: '#F1F7F5',
      surface: '#FFFFFF',
      elevated: '#E6F1ED',
      recessed: '#DFECE8',
      hairline: '#C9DFD8',
      borderStrong: '#93BEB1',
      brandAmber: '#BA6E06',
      accentPrimary: '#0F766E',
      accentSecondary: '#0369A1',
      inkPrimary: '#0E1F1C',
      inkSecondary: '#3E5B55',
      inkMuted: '#68857E',
      inkOnAmber: '#FFFFFF',
    }),
  },
  {
    id: 'ares',
    scheme: 'light',
    name: 'Ares',
    reference: 'Martian Daylight · Iron Oxide',
    colors: deriveThemeColors('light', {
      void: '#FAF4F1',
      surface: '#FFFFFF',
      elevated: '#F3E9E4',
      recessed: '#EDE1DB',
      hairline: '#E2CFC6',
      borderStrong: '#C5A697',
      brandAmber: '#B86B05',
      accentPrimary: '#C2410C',
      accentSecondary: '#9A3412',
      inkPrimary: '#211512',
      inkSecondary: '#5E4943',
      inkMuted: '#8A716A',
      inkOnAmber: '#FFFFFF',
    }),
  },
] as const;

export const DARK_THEME_PALETTES: Record<DarkThemeId, ThemeColors> = {
  umbra: DARK_THEMES[0].colors,
  betelgeuse: DARK_THEMES[1].colors,
  cassiopeia: DARK_THEMES[2].colors,
  europa: DARK_THEMES[3].colors,
  kepler: DARK_THEMES[4].colors,
};

export const LIGHT_THEME_PALETTES: Record<LightThemeId, ThemeColors> = {
  aphelion: LIGHT_THEMES[0].colors,
  solstice: LIGHT_THEMES[1].colors,
  lyra: LIGHT_THEMES[2].colors,
  aurora: LIGHT_THEMES[3].colors,
  ares: LIGHT_THEMES[4].colors,
};

export const SPACE_THEMES_BY_ID: Record<SpaceThemeId, SpaceThemeMeta> = {
  umbra: DARK_THEMES[0],
  betelgeuse: DARK_THEMES[1],
  cassiopeia: DARK_THEMES[2],
  europa: DARK_THEMES[3],
  kepler: DARK_THEMES[4],
  aphelion: LIGHT_THEMES[0],
  solstice: LIGHT_THEMES[1],
  lyra: LIGHT_THEMES[2],
  aurora: LIGHT_THEMES[3],
  ares: LIGHT_THEMES[4],
};

export const FONT_FAMILIES = {
  sansRegular: 'IBMPlexSans-Regular',
  sansMedium: 'IBMPlexSans-Medium',
  sansSemiBold: 'IBMPlexSans-SemiBold',
  monoRegular: 'JetBrainsMono-Regular',
  monoMedium: 'JetBrainsMono-Medium',
  monoSemiBold: 'JetBrainsMono-SemiBold',
} as const;

export const TABULAR_NUMS: Pick<TextStyle, 'fontVariant'> = {
  fontVariant: ['tabular-nums'],
};

export const TYPOGRAPHY = {
  display: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 24,
    lineHeight: 30,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 20,
    lineHeight: 26,
  },
  heading: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  body: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  bodyMedium: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  label: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  caption: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 12,
    lineHeight: 16,
  },
  mono: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  monoMedium: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  monoSemiBold: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  telemetryHeader: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
    fontVariant: ['tabular-nums'],
  },
  wordmark: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: 0.5,
  },
} as const satisfies Record<string, TextStyle>;

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function isDarkThemeId(value: unknown): value is DarkThemeId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(DARK_THEME_PALETTES, value)
  );
}

export function isLightThemeId(value: unknown): value is LightThemeId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(LIGHT_THEME_PALETTES, value)
  );
}

export function resolveActiveThemeId(
  resolvedScheme: ResolvedColorScheme,
  darkTheme: DarkThemeId,
  lightTheme: LightThemeId,
): SpaceThemeId {
  if (resolvedScheme === 'dark') {
    return isDarkThemeId(darkTheme) ? darkTheme : DEFAULT_DARK_THEME;
  }
  return isLightThemeId(lightTheme) ? lightTheme : DEFAULT_LIGHT_THEME;
}

export function resolveThemeColors(
  resolvedScheme: ResolvedColorScheme,
  darkTheme: DarkThemeId,
  lightTheme: LightThemeId,
): ThemeColors {
  if (resolvedScheme === 'dark') {
    const safeDark = isDarkThemeId(darkTheme) ? darkTheme : DEFAULT_DARK_THEME;
    return DARK_THEME_PALETTES[safeDark];
  }
  const safeLight = isLightThemeId(lightTheme) ? lightTheme : DEFAULT_LIGHT_THEME;
  return LIGHT_THEME_PALETTES[safeLight];
}

export function getSpaceThemeMeta(themeId: SpaceThemeId): SpaceThemeMeta {
  return SPACE_THEMES_BY_ID[themeId];
}
