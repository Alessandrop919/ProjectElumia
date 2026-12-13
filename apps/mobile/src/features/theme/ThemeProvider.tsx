import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { useColorScheme } from 'react-native';

import {
  type CachedAppearance,
  clearCachedAppearance,
  DEFAULT_CACHED_APPEARANCE,
  readCachedAppearance,
  writeCachedAppearance,
} from './appearance-storage';
import {
  type DarkThemeId,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  DEFAULT_THEME_MODE,
  isDarkThemeId,
  isLightThemeId,
  isThemeMode,
  type LightThemeId,
  resolveActiveThemeId,
  type ResolvedColorScheme,
  resolveThemeColors,
  type SpaceThemeId,
  type ThemeColors,
  type ThemeMode,
} from './tokens';

export interface ThemeContextValue {
  themeMode: ThemeMode;
  darkTheme: DarkThemeId;
  lightTheme: LightThemeId;
  activeThemeId: SpaceThemeId;
  resolvedScheme: ResolvedColorScheme;
  colors: ThemeColors;
  previewAppearance: (next: Partial<CachedAppearance>) => void;
  commitAppearance: (next: CachedAppearance) => void;
  resetAppearance: () => void;
}

const noop = () => {};

export const DEFAULT_THEME_CONTEXT_VALUE: ThemeContextValue = {
  themeMode: DEFAULT_THEME_MODE,
  darkTheme: DEFAULT_DARK_THEME,
  lightTheme: DEFAULT_LIGHT_THEME,
  activeThemeId: DEFAULT_LIGHT_THEME,
  resolvedScheme: 'light',
  colors: resolveThemeColors('light', DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME),
  previewAppearance: noop,
  commitAppearance: noop,
  resetAppearance: noop,
};

const ThemeContext = createContext<ThemeContextValue>(DEFAULT_THEME_CONTEXT_VALUE);

export function ThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const [appearance, setAppearance] = useState<CachedAppearance>(() => readCachedAppearance());

  const resolvedScheme: ResolvedColorScheme =
    appearance.themeMode === 'system'
      ? systemScheme === 'dark'
        ? 'dark'
        : 'light'
      : appearance.themeMode;

  const activeThemeId = resolveActiveThemeId(
    resolvedScheme,
    appearance.darkTheme,
    appearance.lightTheme,
  );

  const colors = useMemo(
    () => resolveThemeColors(resolvedScheme, appearance.darkTheme, appearance.lightTheme),
    [resolvedScheme, appearance.darkTheme, appearance.lightTheme],
  );

  const previewAppearance = useCallback((next: Partial<CachedAppearance>) => {
    setAppearance((prev) => {
      const nextMode = isThemeMode(next.themeMode) ? next.themeMode : prev.themeMode;
      const nextDark = isDarkThemeId(next.darkTheme) ? next.darkTheme : prev.darkTheme;
      const nextLight = isLightThemeId(next.lightTheme) ? next.lightTheme : prev.lightTheme;

      if (
        prev.themeMode === nextMode &&
        prev.darkTheme === nextDark &&
        prev.lightTheme === nextLight
      ) {
        return prev;
      }

      return {
        themeMode: nextMode,
        darkTheme: nextDark,
        lightTheme: nextLight,
      };
    });
  }, []);

  const commitAppearance = useCallback((next: CachedAppearance) => {
    const safeNext: CachedAppearance = {
      themeMode: isThemeMode(next.themeMode) ? next.themeMode : DEFAULT_THEME_MODE,
      darkTheme: isDarkThemeId(next.darkTheme) ? next.darkTheme : DEFAULT_DARK_THEME,
      lightTheme: isLightThemeId(next.lightTheme) ? next.lightTheme : DEFAULT_LIGHT_THEME,
    };

    setAppearance((prev) => {
      if (
        prev.themeMode === safeNext.themeMode &&
        prev.darkTheme === safeNext.darkTheme &&
        prev.lightTheme === safeNext.lightTheme
      ) {
        return prev;
      }
      return safeNext;
    });
    writeCachedAppearance(safeNext);
  }, []);

  const resetAppearance = useCallback(() => {
    setAppearance((prev) => {
      if (
        prev.themeMode === DEFAULT_CACHED_APPEARANCE.themeMode &&
        prev.darkTheme === DEFAULT_CACHED_APPEARANCE.darkTheme &&
        prev.lightTheme === DEFAULT_CACHED_APPEARANCE.lightTheme
      ) {
        return prev;
      }
      return DEFAULT_CACHED_APPEARANCE;
    });
    void clearCachedAppearance();
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeMode: appearance.themeMode,
      darkTheme: appearance.darkTheme,
      lightTheme: appearance.lightTheme,
      activeThemeId,
      resolvedScheme,
      colors,
      previewAppearance,
      commitAppearance,
      resetAppearance,
    }),
    [
      activeThemeId,
      appearance.darkTheme,
      appearance.lightTheme,
      appearance.themeMode,
      colors,
      commitAppearance,
      previewAppearance,
      resetAppearance,
      resolvedScheme,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
