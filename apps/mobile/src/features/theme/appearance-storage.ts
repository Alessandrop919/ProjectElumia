import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import {
  type AccentColor,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_THEME_MODE,
  isAccentColor,
  isThemeMode,
  type ThemeMode,
} from './tokens';

export const APPEARANCE_STORAGE_KEY = 'elumia.appearance.v1';

export interface CachedAppearance {
  themeMode: ThemeMode;
  accentColor: AccentColor;
}

export const DEFAULT_CACHED_APPEARANCE: CachedAppearance = {
  themeMode: DEFAULT_THEME_MODE,
  accentColor: DEFAULT_ACCENT_COLOR,
};

function getWebLocalStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function parseCachedAppearance(raw: string | null): CachedAppearance {
  if (!raw) {
    return DEFAULT_CACHED_APPEARANCE;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_CACHED_APPEARANCE;
    }

    const record = parsed as Record<string, unknown>;
    if (!isThemeMode(record.themeMode) || !isAccentColor(record.accentColor)) {
      return DEFAULT_CACHED_APPEARANCE;
    }

    return {
      themeMode: record.themeMode,
      accentColor: record.accentColor,
    };
  } catch {
    return DEFAULT_CACHED_APPEARANCE;
  }
}

/**
 * Synchronously reads the locally cached appearance preference so frame 0
 * renders in the saved theme without a cold-start flash.
 */
export function readCachedAppearance(): CachedAppearance {
  try {
    if (Platform.OS === 'web') {
      const storage = getWebLocalStorage();
      return parseCachedAppearance(storage ? storage.getItem(APPEARANCE_STORAGE_KEY) : null);
    }

    return parseCachedAppearance(SecureStore.getItem(APPEARANCE_STORAGE_KEY));
  } catch {
    return DEFAULT_CACHED_APPEARANCE;
  }
}

/**
 * Best-effort synchronous persistence of validated appearance preferences.
 */
export function writeCachedAppearance(appearance: CachedAppearance): void {
  const payload = JSON.stringify({
    themeMode: isThemeMode(appearance.themeMode) ? appearance.themeMode : DEFAULT_THEME_MODE,
    accentColor: isAccentColor(appearance.accentColor)
      ? appearance.accentColor
      : DEFAULT_ACCENT_COLOR,
  });

  try {
    if (Platform.OS === 'web') {
      const storage = getWebLocalStorage();
      storage?.setItem(APPEARANCE_STORAGE_KEY, payload);
      return;
    }

    SecureStore.setItem(APPEARANCE_STORAGE_KEY, payload);
  } catch {
    // Non-critical cache write errors must never disrupt profile usage.
  }
}

/**
 * Removes cached appearance preferences on sign-out for shared-device hygiene.
 */
export async function clearCachedAppearance(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      const storage = getWebLocalStorage();
      storage?.removeItem(APPEARANCE_STORAGE_KEY);
      return;
    }

    await SecureStore.deleteItemAsync(APPEARANCE_STORAGE_KEY);
  } catch {
    // Non-critical cleanup failures must not block sign-out.
  }
}
