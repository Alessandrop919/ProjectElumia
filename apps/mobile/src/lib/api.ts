import { client, getMe, upsertMyProfile } from '@elumia/api-client';

import { supabase } from './supabase';

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';

type UnauthorizedListener = () => void;

const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onApiUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

let interceptorsConfigured = false;

export function configureApiClient(): typeof client {
  const baseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(
    /\/+$/,
    '',
  );

  client.setConfig({ baseUrl });

  if (!interceptorsConfigured) {
    interceptorsConfigured = true;

    client.interceptors.request.use(async (request) => {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;

      if (accessToken && !request.headers.has('Authorization')) {
        request.headers.set('Authorization', `Bearer ${accessToken}`);
      }

      return request;
    });

    client.interceptors.response.use(async (response) => {
      // No custom 401 refresh-retry interceptor (ADR-0002): avoid racing
      // supabase-js refresh-token rotation; clear local session directly.
      if (response.status === 401) {
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } finally {
          for (const listener of unauthorizedListeners) {
            listener();
          }
        }
      }

      return response;
    });
  }

  return client;
}

export const apiClient = configureApiClient();
export { getMe, upsertMyProfile };
