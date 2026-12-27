import type { ErrorResponse, MeResponse } from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { liveWorkoutStore } from '@/features/workouts/live-workout-store';
import { apiClient, getMe, onApiUnauthorized } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import { scrubWebAuthUrlParams } from './deep-links';

export type AuthStatus =
  | 'Bootstrapping'
  | 'Unauthenticated'
  | 'PasswordRecovery'
  | 'NetworkError'
  | 'NeedsProfile'
  | 'Completed';

export interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  me: MeResponse | null;
  bootstrapError: string | null;
  authError: string | null;
  clearAuthError: () => void;
  enterPasswordRecovery: () => void;
  retryBootstrap: () => Promise<void>;
  refreshMe: () => Promise<MeResponse | null>;
  setMeProfile: (nextMe: MeResponse) => void;
  signOutLocal: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEFAULT_BOOTSTRAP_ERROR =
  'Unable to reach the server. Check your connection and try again.';
const DEFAULT_SESSION_ERROR =
  'Your session could not be verified or has expired. Please sign in again.';

function extractErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const maybeEnvelope = error as ErrorResponse;
    if (typeof maybeEnvelope.error?.message === 'string' && maybeEnvelope.error.message.trim()) {
      return maybeEnvelope.error.message;
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return DEFAULT_BOOTSTRAP_ERROR;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('Bootstrapping');
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Refs are accessed exclusively inside effects and callbacks (React Compiler compliant).
  const isMountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const passwordRecoveryRef = useRef(false);
  const settledUserIdRef = useRef<string | null>(null);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const loadMeForSession = useCallback(
    async (activeSession: Session): Promise<MeResponse | null> => {
      const seq = ++requestSeqRef.current;

      setSession(activeSession);
      setBootstrapError(null);
      setAuthError(null);

      try {
        // Send this session's own token: after a cross-tab SIGNED_IN, storage can still read
        // empty, and the resulting 401 would sign out the valid session in every tab.
        const result = await getMe({
          client: apiClient,
          headers: { Authorization: `Bearer ${activeSession.access_token}` },
        });

        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return null;
        }

        if (passwordRecoveryRef.current) {
          setStatus('PasswordRecovery');
          return null;
        }

        if (result.data) {
          setMe(result.data);
          setBootstrapError(null);
          setAuthError(null);
          setStatus(
            result.data.onboarding_state === 'completed' ? 'Completed' : 'NeedsProfile',
          );
          return result.data;
        }

        const httpStatus = result.response?.status;
        if (httpStatus === 401) {
          settledUserIdRef.current = null;
          passwordRecoveryRef.current = false;
          try {
            await supabase.auth.signOut({ scope: 'local' });
          } finally {
            if (isMountedRef.current) {
              setSession(null);
              setMe(null);
              setBootstrapError(null);
              setAuthError(DEFAULT_SESSION_ERROR);
              setStatus('Unauthenticated');
            }
          }
          return null;
        }

        // Preserve the stored session on network failures, 503, or other transient errors.
        setBootstrapError(extractErrorMessage(result.error));
        setStatus('NetworkError');
        return null;
      } catch (err) {
        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return null;
        }

        if (passwordRecoveryRef.current) {
          setStatus('PasswordRecovery');
          return null;
        }

        setBootstrapError(extractErrorMessage(err));
        setStatus('NetworkError');
        return null;
      }
    },
    [],
  );

  const runBootstrap = useCallback(async () => {
    const seq = ++requestSeqRef.current;

    try {
      const { data, error } = await supabase.auth.getSession();

      if (!isMountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      if (passwordRecoveryRef.current) {
        setSession(data.session ?? null);
        setStatus('PasswordRecovery');
        return;
      }

      if (error || !data.session) {
        setSession(null);
        setMe(null);
        setBootstrapError(null);
        setStatus('Unauthenticated');
        return;
      }

      scrubWebAuthUrlParams();
      await loadMeForSession(data.session);
    } catch (err) {
      if (!isMountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      if (passwordRecoveryRef.current) {
        setStatus('PasswordRecovery');
        return;
      }

      setBootstrapError(extractErrorMessage(err));
      setStatus('NetworkError');
    }
  }, [loadMeForSession]);

  const enterPasswordRecovery = useCallback(() => {
    requestSeqRef.current += 1;
    settledUserIdRef.current = null;
    passwordRecoveryRef.current = true;
    setBootstrapError(null);
    setAuthError(null);
    setMe(null);
    setStatus('PasswordRecovery');
  }, []);

  const retryBootstrap = useCallback(async () => {
    if (!passwordRecoveryRef.current) {
      setStatus('Bootstrapping');
      setBootstrapError(null);
      setAuthError(null);
    }
    await runBootstrap();
  }, [runBootstrap]);

  const refreshMe = useCallback(async (): Promise<MeResponse | null> => {
    const { data, error } = await supabase.auth.getSession();
    if (!isMountedRef.current) {
      return null;
    }

    if (error || !data.session) {
      settledUserIdRef.current = null;
      passwordRecoveryRef.current = false;
      setSession(null);
      setMe(null);
      setBootstrapError(null);
      setStatus('Unauthenticated');
      return null;
    }

    return loadMeForSession(data.session);
  }, [loadMeForSession]);

  const setMeProfile = useCallback((nextMe: MeResponse) => {
    requestSeqRef.current += 1;
    setMe(nextMe);
    setBootstrapError(null);
    setAuthError(null);
    setStatus(nextMe.onboarding_state === 'completed' ? 'Completed' : 'NeedsProfile');
  }, []);

  const signOutLocal = useCallback(async () => {
    requestSeqRef.current += 1;
    settledUserIdRef.current = null;
    passwordRecoveryRef.current = false;
    // Only a chosen sign-out deletes the workout in progress; an expired session keeps it.
    liveWorkoutStore.clear();
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } finally {
      if (isMountedRef.current) {
        setSession(null);
        setMe(null);
        setBootstrapError(null);
        setAuthError(null);
        setStatus('Unauthenticated');
      }
    }
  }, []);

  useEffect(() => {
    // Screens worth keeping mounted: the app and the onboarding form.
    const isSettled = status === 'Completed' || status === 'NeedsProfile';
    settledUserIdRef.current = isSettled ? (session?.user.id ?? null) : null;
  }, [status, session]);

  useEffect(() => {
    isMountedRef.current = true;

    const unsubscribeUnauthorized = onApiUnauthorized(() => {
      requestSeqRef.current += 1;
      settledUserIdRef.current = null;
      passwordRecoveryRef.current = false;
      if (isMountedRef.current) {
        setSession(null);
        setMe(null);
        setBootstrapError(null);
        setAuthError(DEFAULT_SESSION_ERROR);
        setStatus('Unauthenticated');
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMountedRef.current) {
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        requestSeqRef.current += 1;
        settledUserIdRef.current = null;
        passwordRecoveryRef.current = true;
        scrubWebAuthUrlParams();
        setSession(nextSession);
        setMe(null);
        setBootstrapError(null);
        setAuthError(null);
        setStatus('PasswordRecovery');
        return;
      }

      if (event === 'SIGNED_OUT') {
        requestSeqRef.current += 1;
        settledUserIdRef.current = null;
        passwordRecoveryRef.current = false;
        setSession(null);
        setMe(null);
        setBootstrapError(null);
        setStatus('Unauthenticated');
        return;
      }

      if (event === 'SIGNED_IN') {
        scrubWebAuthUrlParams();
        setAuthError(null);
        if (passwordRecoveryRef.current) {
          setSession(nextSession);
          setStatus('PasswordRecovery');
          return;
        }
        // Supabase repeats SIGNED_IN when a web tab regains focus. Bootstrapping again
        // would unmount the current screen and drop unsaved input.
        if (nextSession && nextSession.user.id === settledUserIdRef.current) {
          setSession(nextSession);
          return;
        }
        if (nextSession) {
          setStatus('Bootstrapping');
          void loadMeForSession(nextSession);
        }
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        if (nextSession) {
          setSession(nextSession);
        }
      }
    });

    void Promise.resolve().then(() => runBootstrap());

    return () => {
      isMountedRef.current = false;
      unsubscribeUnauthorized();
      subscription.unsubscribe();
    };
  }, [loadMeForSession, runBootstrap]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      me,
      bootstrapError,
      authError,
      clearAuthError,
      enterPasswordRecovery,
      retryBootstrap,
      refreshMe,
      setMeProfile,
      signOutLocal,
    }),
    [
      status,
      session,
      me,
      bootstrapError,
      authError,
      clearAuthError,
      enterPasswordRecovery,
      retryBootstrap,
      refreshMe,
      setMeProfile,
      signOutLocal,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
