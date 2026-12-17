import type { MeResponse, SamsungHealthIntegrationResponse } from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { strToU8, zipSync } from 'fflate';
import { type ReactNode, useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { IntegrationsScreen } from '@/features/health/IntegrationsScreen';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const mockBytes = jest.fn();
const mockDelete = jest.fn();
const mockFileCtor = jest.fn();

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  File: function File(this: object, uri: string) {
    mockFileCtor(uri);
    Object.assign(this, { bytes: mockBytes, delete: mockDelete });
  },
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const ME: MeResponse = {
  user_id: '11111111-1111-1111-1111-111111111111',
  onboarding_state: 'completed',
  profile: {
    display_name: 'Ada Lovelace',
    locale: 'en-US',
    timezone: 'UTC',
    unit_system: 'metric',
    avatar_url: '',
    theme_mode: 'system',
    dark_theme: 'umbra',
    light_theme: 'aphelion',
    created_at: '2026-12-12T00:00:00Z',
    updated_at: '2026-12-12T00:00:00Z',
  },
};

const CONSENTED: SamsungHealthIntegrationResponse = {
  consented_at: '2026-12-17T10:00:00Z',
  last_import_at: null,
  external_activity_count: 0,
  archived_record_count: 0,
};
const RESULT = {
  added: 3,
  updated: 2,
  unchanged: 1,
  skipped: { invalid_row: 1, invalid_id: 0, invalid_time: 1, invalid_offset: 0, other_source: 0 },
};

const CSV = 'com.samsung.shealth.exercise,1,2\r\nheader\r\n"SECRET ""row""",é\n';
const NAME = 'com.samsung.shealth.exercise.20261217093000.csv';

function json(status: number, body?: unknown): Response {
  const payload = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' && body !== undefined ? 'application/json' : null,
    },
    text: async () => payload,
    json: async () => body,
  } as unknown as Response;
}

function zip(files: Record<string, string>): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('Samsung Health import flow', () => {
  const originalFetch = globalThis.fetch;
  const getDocument = DocumentPicker.getDocumentAsync as jest.Mock;
  let imports: { contentType: string | null; body: string }[];
  let importResponses: (() => Response)[];
  let integration: SamsungHealthIntegrationResponse;

  beforeEach(() => {
    jest.clearAllMocks();
    imports = [];
    integration = CONSENTED;
    importResponses = [() => json(200, RESULT)];
    (useRouter as jest.Mock).mockReturnValue({ push: jest.fn(), replace: jest.fn(), back: jest.fn() });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: {
        session: { access_token: 'token', user: { id: ME.user_id } } as unknown as Session,
      },
      error: null,
    });
    jest.replaceProperty(Platform, 'OS', 'android');
    globalThis.fetch = jest.fn(async (input: string | Request) => {
      const request = input as Request;
      const path = new URL(request.url).pathname;
      if (path === '/v1/me') {
        return json(200, ME);
      }
      if (path === '/v1/health/integrations/samsung-health') {
        return json(200, integration);
      }
      if (path === '/v1/health/samsung-health/exercise-imports') {
        imports.push({
          contentType: request.headers.get('Content-Type'),
          body: await request.text(),
        });
        return (importResponses[imports.length - 1] ?? importResponses[0])();
      }
      return json(404);
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  async function openAndImport() {
    await render(
      <Providers>
        <IntegrationsScreen />
      </Providers>,
    );
    await fireEvent.press(await screen.findByTestId('integrations-import'));
  }

  function pickAndroid(bytes: Uint8Array, size = bytes.length) {
    getDocument.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cache/export.zip', name: 'export.zip', size }],
    });
    mockBytes.mockResolvedValue(bytes);
  }

  it('sends only the exact CSV as text/csv, shows the counts and removes the cached copy', async () => {
    const logs = [
      jest.spyOn(console, 'log').mockImplementation(() => {}),
      jest.spyOn(console, 'warn').mockImplementation(() => {}),
      jest.spyOn(console, 'error').mockImplementation(() => {}),
    ];
    pickAndroid(
      zip({
        [`Samsung Health/${NAME}`]: CSV,
        'com.samsung.shealth.exercise.weather.20261217093000.csv': 'weather',
      }),
    );
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());
    expect(imports).toEqual([{ contentType: 'text/csv', body: CSV }]);
    expect(getDocument).toHaveBeenCalledWith({
      type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    expect(mockFileCtor).toHaveBeenCalledWith('file:///cache/export.zip');
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Added: 3')).toBeTruthy();
    expect(screen.getByText('Updated: 2')).toBeTruthy();
    expect(screen.getByText('Unchanged: 1')).toBeTruthy();
    expect(screen.getByText('Skipped: 2')).toBeTruthy();
    for (const spy of logs) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain('SECRET');
    }
  });

  it('reads the picked file on Web without the file system module', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const bytes = zip({ [NAME]: CSV });
    getDocument.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'blob:x',
          name: 'export.zip',
          size: bytes.length,
          file: { arrayBuffer: async () => bytes.buffer.slice(0) },
        },
      ],
    });
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());
    expect(imports).toEqual([{ contentType: 'text/csv', body: CSV }]);
    expect(mockFileCtor).not.toHaveBeenCalled();
  });

  it('rejects a ZIP without the sessions file, sends nothing and still deletes the copy', async () => {
    pickAndroid(zip({ 'com.samsung.shealth.exercise.weather.1.csv': 'weather' }));
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-error')).toBeTruthy());
    expect(imports).toHaveLength(0);
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it('rejects a file above 300 MiB before reading it', async () => {
    pickAndroid(zip({ [NAME]: CSV }), 300 * 1024 * 1024 + 1);
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-error')).toBeTruthy());
    expect(mockBytes).not.toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(imports).toHaveLength(0);
  });

  it('does nothing when the picker is cancelled', async () => {
    getDocument.mockResolvedValue({ canceled: true, assets: null });
    await openAndImport();

    await waitFor(() => expect(getDocument).toHaveBeenCalled());
    expect(screen.queryByTestId('integrations-import-error')).toBeNull();
    expect(imports).toHaveLength(0);
  });

  it('keeps the screen on failure and Retry uploads the same CSV without picking again', async () => {
    importResponses = [
      () => json(503, { error: { code: 'x', message: 'Import offline.', details: null } }),
      () => json(200, RESULT),
    ];
    pickAndroid(zip({ [NAME]: CSV }));
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-error')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('integrations-import-error-retry'));

    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());
    expect(imports.map((entry) => entry.body)).toEqual([CSV, CSV]);
    expect(getDocument).toHaveBeenCalledTimes(1);
  });

  it('refreshes the entry after an import and enables Delete', async () => {
    integration = { ...CONSENTED };
    pickAndroid(zip({ [NAME]: CSV }));
    await render(
      <Providers>
        <IntegrationsScreen />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('integrations-empty')).toBeTruthy());
    expect(screen.getByTestId('integrations-delete').props.accessibilityState.disabled).toBe(true);

    integration = { ...CONSENTED, last_import_at: '2026-12-17T11:00:00Z', external_activity_count: 6 };
    await fireEvent.press(screen.getByTestId('integrations-import'));

    await waitFor(() => expect(screen.queryByTestId('integrations-empty')).toBeNull());
    expect(screen.getByTestId('integrations-count').props.children.join('')).toContain('6');
    expect(screen.getByTestId('integrations-delete').props.accessibilityState.disabled).toBe(false);
  });

  it('continues the import after consent on native, and not on Web', async () => {
    let refocus!: () => void;
    (useFocusEffect as jest.Mock).mockImplementation((effect: () => void) => {
      refocus = effect;
      useEffect(effect, [effect]);
    });
    integration = { ...CONSENTED, consented_at: null };
    pickAndroid(zip({ [NAME]: CSV }));
    await render(
      <Providers>
        <IntegrationsScreen />
      </Providers>,
    );
    await fireEvent.press(await screen.findByTestId('integrations-import'));
    expect(getDocument).not.toHaveBeenCalled();

    integration = CONSENTED;
    await act(async () => refocus());
    await waitFor(() => expect(getDocument).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(imports).toHaveLength(1));
  });

  it('does not open the picker by itself after consent on Web', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    let refocus!: () => void;
    (useFocusEffect as jest.Mock).mockImplementation((effect: () => void) => {
      refocus = effect;
      useEffect(effect, [effect]);
    });
    integration = { ...CONSENTED, consented_at: null };
    await render(
      <Providers>
        <IntegrationsScreen />
      </Providers>,
    );
    await fireEvent.press(await screen.findByTestId('integrations-import'));

    integration = CONSENTED;
    await act(async () => refocus());
    await waitFor(() =>
      expect(screen.getByTestId('integrations-consent-tag-text').props.children).toBe(
        '[consent: given]',
      ),
    );
    expect(getDocument).not.toHaveBeenCalled();
  });
});
