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
  type AccentColor,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_THEME_MODE,
  type ResolvedColorScheme,
  resolveThemeColors,
  type ThemeColors,
  type ThemeMode,
} from './tokens';

export interface ThemeContextValue {
  themeMode: ThemeMode;
  accentColor: AccentColor;
  resolvedScheme: ResolvedColorScheme;
  colors: ThemeColors;
  previewAppearance: (next: Partial<CachedAppearance>) => void;
  commitAppearance: (next: CachedAppearance) => void;
  resetAppearance: () => void;
}

const noop = () => {};

export const DEFAULT_THEME_CONTEXT_VALUE: ThemeContextValue = {
  themeMode: DEFAULT_THEME_MODE,
  accentColor: DEFAULT_ACCENT_COLOR,
  resolvedScheme: 'light',
  colors: resolveThemeColors('light', DEFAULT_ACCENT_COLOR),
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

  const colors = useMemo(
    () => resolveThemeColors(resolvedScheme, appearance.accentColor),
    [resolvedScheme, appearance.accentColor],
  );

  const previewAppearance = useCallback((next: Partial<CachedAppearance>) => {
    setAppearance((prev) => {
      const nextMode = next.themeMode ?? prev.themeMode;
      const nextAccent = next.accentColor ?? prev.accentColor;
      if (prev.themeMode === nextMode && prev.accentColor === nextAccent) {
        return prev;
      }
      return { themeMode: nextMode, accentColor: nextAccent };
    });
  }, []);

  const commitAppearance = useCallback((next: CachedAppearance) => {
    setAppearance((prev) => {
      if (prev.themeMode === next.themeMode && prev.accentColor === next.accentColor) {
        return prev;
      }
      return { themeMode: next.themeMode, accentColor: next.accentColor };
    });
    writeCachedAppearance(next);
  }, []);

  const resetAppearance = useCallback(() => {
    setAppearance((prev) => {
      if (
        prev.themeMode === DEFAULT_CACHED_APPEARANCE.themeMode &&
        prev.accentColor === DEFAULT_CACHED_APPEARANCE.accentColor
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
      accentColor: appearance.accentColor,
      resolvedScheme,
      colors,
      previewAppearance,
      commitAppearance,
      resetAppearance,
    }),
    [
      appearance.accentColor,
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
