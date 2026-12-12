import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

export type AuthDeepLinkRoute = 'callback' | 'reset-password';

export interface ParsedAuthDeepLink {
  route: AuthDeepLinkRoute | null;
  code: string | null;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

const AUTH_URL_PARAM_KEYS = new Set([
  'code',
  'error',
  'error_code',
  'error_description',
  'access_token',
  'refresh_token',
  'type',
]);

function readSingleParam(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseHashParams(url: string): Record<string, string> {
  const hashIndex = url.indexOf('#');
  if (hashIndex === -1) {
    return {};
  }

  const fragment = url.slice(hashIndex + 1);
  if (!fragment) {
    return {};
  }

  const params: Record<string, string> = {};
  const searchParams = new URLSearchParams(fragment);
  searchParams.forEach((value, key) => {
    params[key] = value;
  });
  return params;
}

function resolveAuthRoute(
  scheme: string | null,
  hostname: string | null,
  path: string | null,
): AuthDeepLinkRoute | null {
  const normalizedPath = (path ?? '').replace(/^\/+|\/+$/g, '');
  const normalizedHost = (hostname ?? '').replace(/^\/+|\/+$/g, '');

  // For custom scheme URLs like `elumia://callback?code=...`, `expo-linking`
  // parses `callback` as `hostname` with an empty `path`.
  const candidate =
    scheme === 'elumia'
      ? [normalizedHost, normalizedPath].filter(Boolean).join('/')
      : normalizedPath;

  if (candidate === 'callback') {
    return 'callback';
  }
  if (candidate === 'reset-password') {
    return 'reset-password';
  }
  return null;
}

/**
 * Parses an incoming native deep link (`elumia://callback`, `elumia://reset-password`)
 * or Web auth redirect URL to extract the route, PKCE `code`, and any OAuth/GoTrue
 * error query/hash parameters.
 */
export function parseAuthDeepLink(url: string | null | undefined): ParsedAuthDeepLink {
  if (!url || typeof url !== 'string') {
    return {
      route: null,
      code: null,
      error: null,
      errorCode: null,
      errorDescription: null,
    };
  }

  const parsed = Linking.parse(url);
  const queryParams = parsed.queryParams ?? {};
  const hashParams = parseHashParams(url);

  const route = resolveAuthRoute(parsed.scheme, parsed.hostname, parsed.path);
  const code = readSingleParam(queryParams.code) ?? readSingleParam(hashParams.code);
  const error = readSingleParam(queryParams.error) ?? readSingleParam(hashParams.error);
  const errorCode =
    readSingleParam(queryParams.error_code) ?? readSingleParam(hashParams.error_code);
  const errorDescription =
    readSingleParam(queryParams.error_description) ??
    readSingleParam(hashParams.error_description);

  return {
    route,
    code,
    error,
    errorCode,
    errorDescription,
  };
}

/**
 * Builds the exact redirect URL allow-listed in `supabase/config.jsonc`
 * for the active platform.
 */
export function getAuthRedirectUrl(route: AuthDeepLinkRoute): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/${route}`;
  }
  return `elumia://${route}`;
}

/**
 * Scrubs sensitive auth query/hash parameters (`code`, tokens, auth errors)
 * from browser history on Web SPA without triggering a page reload (ADR-0002).
 */
export function scrubWebAuthUrlParams(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return;
  }

  const { location, history } = window;
  if (!location || !history || typeof history.replaceState !== 'function') {
    return;
  }

  const searchParams = new URLSearchParams(location.search);
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));

  let shouldScrub = false;
  for (const key of AUTH_URL_PARAM_KEYS) {
    if (searchParams.has(key) || hashParams.has(key)) {
      shouldScrub = true;
      break;
    }
  }

  if (shouldScrub) {
    history.replaceState(null, '', location.pathname);
  }
}
