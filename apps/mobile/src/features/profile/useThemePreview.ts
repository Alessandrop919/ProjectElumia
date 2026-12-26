import type { ProfileResponse } from '@elumia/api-client';
import { usePathname, useSegments } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import { useDraft } from '@/features/profile/useDraft';
import type { CachedAppearance } from '@/features/theme/appearance-storage';
import { useTheme } from '@/features/theme/ThemeProvider';
import {
  type DarkThemeId,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  DEFAULT_THEME_MODE,
  type LightThemeId,
  type ThemeMode,
} from '@/features/theme/tokens';

/**
 * Theme drafts of the `Profile` form, previewed as they are chosen. The saved theme comes back on
 * leaving `Profile` unsaved, but not after a save or a sign out.
 */
export function useThemePreview(savedProfile: ProfileResponse | null) {
  const { previewAppearance } = useTheme();
  const segments: string[] = useSegments();
  const pathname = usePathname();
  const savedThemeMode = savedProfile?.theme_mode ?? DEFAULT_THEME_MODE;
  const savedDarkTheme = savedProfile?.dark_theme ?? DEFAULT_DARK_THEME;
  const savedLightTheme = savedProfile?.light_theme ?? DEFAULT_LIGHT_THEME;

  const [themeMode, setThemeMode, resetThemeMode] = useDraft<ThemeMode>(savedThemeMode);
  const [darkTheme, setDarkTheme, resetDarkTheme] = useDraft<DarkThemeId>(savedDarkTheme);
  const [lightTheme, setLightTheme, resetLightTheme] = useDraft<LightThemeId>(savedLightTheme);

  const savedAppearanceRef = useRef<CachedAppearance>({
    themeMode: savedThemeMode,
    darkTheme: savedDarkTheme,
    lightTheme: savedLightTheme,
  });
  const hasUnsavedThemePreviewRef = useRef(false);
  const isSigningOutRef = useRef(false);
  const wasOnProfileRef = useRef(false);

  useEffect(() => {
    savedAppearanceRef.current = {
      themeMode: savedThemeMode,
      darkTheme: savedDarkTheme,
      lightTheme: savedLightTheme,
    };
  }, [savedDarkTheme, savedLightTheme, savedThemeMode]);

  const revertUnsavedPreview = useCallback(() => {
    if (!hasUnsavedThemePreviewRef.current || isSigningOutRef.current) {
      return;
    }
    hasUnsavedThemePreviewRef.current = false;
    resetThemeMode();
    resetDarkTheme();
    resetLightTheme();
    previewAppearance(savedAppearanceRef.current);
  }, [previewAppearance, resetDarkTheme, resetLightTheme, resetThemeMode]);

  const isProfileRoute =
    pathname === '/profile' ||
    pathname === '/(app)/profile' ||
    (segments[0] === '(app)' && segments[1] === 'profile');

  useEffect(() => {
    if (isProfileRoute) {
      wasOnProfileRef.current = true;
      return;
    }
    if (wasOnProfileRef.current) {
      wasOnProfileRef.current = false;
      revertUnsavedPreview();
    }
  }, [isProfileRoute, revertUnsavedPreview]);

  useEffect(() => {
    return () => {
      revertUnsavedPreview();
    };
  }, [revertUnsavedPreview]);

  const preview = (appearance: CachedAppearance) => {
    hasUnsavedThemePreviewRef.current = true;
    previewAppearance(appearance);
  };

  return {
    themeMode,
    darkTheme,
    lightTheme,
    selectThemeMode: (nextMode: ThemeMode) => {
      setThemeMode(nextMode);
      preview({ themeMode: nextMode, darkTheme, lightTheme });
    },
    selectDarkTheme: (nextDark: DarkThemeId) => {
      setDarkTheme(nextDark);
      preview({ themeMode, darkTheme: nextDark, lightTheme });
    },
    selectLightTheme: (nextLight: LightThemeId) => {
      setLightTheme(nextLight);
      preview({ themeMode, darkTheme, lightTheme: nextLight });
    },
    /** Drops the drafts for the saved values, without touching the preview. */
    resetDrafts: () => {
      resetThemeMode();
      resetDarkTheme();
      resetLightTheme();
    },
    /** The current preview stays: it was saved, or the session is gone. */
    keepPreview: () => {
      hasUnsavedThemePreviewRef.current = false;
    },
    /** Never restore again: the user is signing out. */
    stopRestoring: () => {
      isSigningOutRef.current = true;
      hasUnsavedThemePreviewRef.current = false;
    },
  };
}
