import { createClient } from '@supabase/supabase-js';
import { AppState, type AppStateStatus, Platform } from 'react-native';

import { sessionStorageAdapter } from './session-storage';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    storage: sessionStorageAdapter,
    autoRefreshToken: true,
    persistSession: true,
    flowType: 'pkce',
    detectSessionInUrl: Platform.OS === 'web',
  },
});

let appStateListenerRegistered = false;

/**
 * Hooks React Native `AppState` transitions to Supabase auto-refresh on native
 * platforms so access tokens refresh while foregrounded and stop when backgrounded.
 */
export function registerSupabaseAppStateRefresh(): (() => void) | null {
  if (Platform.OS === 'web' || appStateListenerRegistered) {
    return null;
  }

  appStateListenerRegistered = true;

  const handleAppStateChange = (state: AppStateStatus) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  };

  const subscription = AppState.addEventListener('change', handleAppStateChange);

  if (AppState.currentState === 'active') {
    supabase.auth.startAutoRefresh();
  }

  return () => {
    subscription.remove();
    appStateListenerRegistered = false;
  };
}

registerSupabaseAppStateRefresh();
