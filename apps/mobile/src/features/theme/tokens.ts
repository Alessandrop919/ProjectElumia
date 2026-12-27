import type { ProfileResponse } from '@elumia/api-client';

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

export interface SpaceThemeMeta<T extends SpaceThemeId = SpaceThemeId> {
  id: T;
  scheme: ResolvedColorScheme;
  name: string;
  reference: string;
}

export const DARK_THEMES: readonly SpaceThemeMeta<DarkThemeId>[] = [
  {
    id: 'umbra',
    scheme: 'dark',
    name: 'Umbra',
    reference: 'Lunar eclipse shadow, neutral light',
  },
  {
    id: 'betelgeuse',
    scheme: 'dark',
    name: 'Betelgeuse',
    reference: 'Red supergiant in Orion',
  },
  {
    id: 'cassiopeia',
    scheme: 'dark',
    name: 'Cassiopeia',
    reference: 'Cas A supernova remnant',
  },
  {
    id: 'europa',
    scheme: 'dark',
    name: 'Europa',
    reference: 'Ice moon of Jupiter',
  },
  {
    id: 'kepler',
    scheme: 'dark',
    name: 'Kepler',
    reference: 'Habitable-zone planets',
  },
] as const;

export const LIGHT_THEMES: readonly SpaceThemeMeta<LightThemeId>[] = [
  {
    id: 'aphelion',
    scheme: 'light',
    name: 'Aphelion',
    reference: 'Earth at its farthest from the Sun, clear dawn',
  },
  {
    id: 'solstice',
    scheme: 'light',
    name: 'Solstice',
    reference: 'Longest day, warm light',
  },
  {
    id: 'lyra',
    scheme: 'light',
    name: 'Lyra',
    reference: 'Vega at first light',
  },
  {
    id: 'aurora',
    scheme: 'light',
    name: 'Aurora',
    reference: 'Polar ionosphere',
  },
  {
    id: 'ares',
    scheme: 'light',
    name: 'Ares',
    reference: 'Daylight on Mars',
  },
] as const;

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

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function isDarkThemeId(value: unknown): value is DarkThemeId {
  return DARK_THEMES.some((theme) => theme.id === value);
}

export function isLightThemeId(value: unknown): value is LightThemeId {
  return LIGHT_THEMES.some((theme) => theme.id === value);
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
