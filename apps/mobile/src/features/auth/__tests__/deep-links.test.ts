import { Platform } from 'react-native';

import {
  getAuthRedirectUrl,
  parseAuthDeepLink,
  scrubWebAuthUrlParams,
} from '../deep-links';

describe('parseAuthDeepLink', () => {
  it('extracts route and PKCE code from native callback deep link', () => {
    const parsed = parseAuthDeepLink('elumia://callback?code=pkce-code-123');

    expect(parsed).toEqual({
      route: 'callback',
      code: 'pkce-code-123',
      error: null,
      errorCode: null,
      errorDescription: null,
    });
  });

  it('extracts route and PKCE code from native reset-password deep link', () => {
    const parsed = parseAuthDeepLink('elumia://reset-password?code=reset-code-456');

    expect(parsed).toEqual({
      route: 'reset-password',
      code: 'reset-code-456',
      error: null,
      errorCode: null,
      errorDescription: null,
    });
  });

  it('extracts route and PKCE code from web callback and reset-password URLs', () => {
    expect(parseAuthDeepLink('http://localhost:8081/callback?code=web-1')).toMatchObject({
      route: 'callback',
      code: 'web-1',
    });

    expect(
      parseAuthDeepLink('http://127.0.0.1:8081/reset-password?code=web-reset-2'),
    ).toMatchObject({
      route: 'reset-password',
      code: 'web-reset-2',
    });
  });

  it('returns null route for unrecognized paths and null code when missing or blank', () => {
    expect(parseAuthDeepLink('elumia://unknown?code=abc')).toMatchObject({
      route: null,
      code: 'abc',
    });

    expect(parseAuthDeepLink('elumia://callback?code=%20%20')).toMatchObject({
      route: 'callback',
      code: null,
    });

    expect(parseAuthDeepLink(null)).toEqual({
      route: null,
      code: null,
      error: null,
      errorCode: null,
      errorDescription: null,
    });
  });

  it('extracts error details from query parameters and hash fragments', () => {
    const fromQuery = parseAuthDeepLink(
      'elumia://reset-password?error=access_denied&error_code=otp_expired&error_description=Link+expired',
    );
    expect(fromQuery).toEqual({
      route: 'reset-password',
      code: null,
      error: 'access_denied',
      errorCode: 'otp_expired',
      errorDescription: 'Link expired',
    });

    const fromHash = parseAuthDeepLink(
      'http://localhost:8081/callback#error=server_error&error_description=Temporary+failure',
    );
    expect(fromHash).toEqual({
      route: 'callback',
      code: null,
      error: 'server_error',
      errorCode: null,
      errorDescription: 'Temporary failure',
    });
  });
});

describe('getAuthRedirectUrl', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('returns custom elumia:// scheme on native platforms', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    expect(getAuthRedirectUrl('callback')).toBe('elumia://callback');
    expect(getAuthRedirectUrl('reset-password')).toBe('elumia://reset-password');
  });
});

describe('scrubWebAuthUrlParams', () => {
  const originalOS = Platform.OS;
  const originalWindow = globalThis.window;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  });

  it('calls history.replaceState on Web when auth parameters are present', () => {
    const replaceState = jest.fn();
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    Object.defineProperty(globalThis, 'window', {
      value: {
        location: {
          pathname: '/callback',
          search: '?code=secret-pkce-code',
          hash: '',
        },
        history: { replaceState },
      },
      configurable: true,
      writable: true,
    });

    scrubWebAuthUrlParams();

    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/callback');
  });

  it('does not call history.replaceState when no auth parameters are present', () => {
    const replaceState = jest.fn();
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    Object.defineProperty(globalThis, 'window', {
      value: {
        location: {
          pathname: '/profile',
          search: '?tab=settings',
          hash: '',
        },
        history: { replaceState },
      },
      configurable: true,
      writable: true,
    });

    scrubWebAuthUrlParams();

    expect(replaceState).not.toHaveBeenCalled();
  });
});
