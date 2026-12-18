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
import { buildChunkPlan, CHUNK_LIMITS_VERSION } from '@/features/health/chunk-plan';
import { IntegrationsScreen } from '@/features/health/IntegrationsScreen';
import {
  createResumeStore,
  getResumeStore,
  newResumeState,
  type ResumeBackend,
  resumeKey,
} from '@/features/health/resume-store';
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
  Paths: { document: 'file:///documents' },
}));
jest.mock('@/features/health/resume-store', () => ({
  ...jest.requireActual('@/features/health/resume-store'),
  getResumeStore: jest.fn(),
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

const GENERATION = '22222222-2222-2222-2222-222222222222';
const STAMP = '20261217093000';
const EXERCISE = 'com.samsung.shealth.exercise';
const SLEEP = 'com.samsung.shealth.sleep';
// Plan: chunk 1 = exercise CSV, chunk 2 = sleep CSV, chunk 3 = exercise files.
const ZIP_FILES = {
  [`Samsung Health/${EXERCISE}.${STAMP}.csv`]: `${EXERCISE},1,2\r\nheader\r\n"SECRET ""row""",é\nrow2\n`,
  [`${SLEEP}.${STAMP}.csv`]: `${SLEEP},1,2\nheader\nSECRETSLEEP\n`,
  [`jsons/${EXERCISE}/a/rec1.json`]: '{"v":"SECRETJSON"}',
};

type Call = { path: string; body: string };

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

const CSV_OK = (category: string) =>
  json(200, {
    kind: 'csv',
    category,
    added: 2,
    updated: 1,
    unchanged: 0,
    skipped: { excluded_category: 0, invalid_id: 0, invalid_offset: 0, invalid_row: 1, invalid_time: 0, other_source: 0 },
  });
const FILES_OK = (category: string) =>
  json(200, {
    kind: 'files',
    category,
    files_added: 1,
    files_updated: 0,
    files_unchanged: 0,
    skipped: { invalid_json: 0, no_record: 0, older_export: 0, record_too_large: 0 },
  });

function Providers({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('Samsung Health archive import flow', () => {
  const originalFetch = globalThis.fetch;
  const getDocument = DocumentPicker.getDocumentAsync as jest.Mock;
  let calls: Call[];
  let integration: SamsungHealthIntegrationResponse;
  let memory: string | null;
  let chunkHandler: (body: Record<string, unknown>, request: Request, index: number) => Response | Promise<Response>;
  let completeHandler: () => Response;

  const store = () =>
    createResumeStore({
      read: async () => memory,
      write: async (content) => {
        memory = content;
      },
      remove: async () => {
        memory = null;
      },
    } satisfies ResumeBackend);
  const chunkCalls = () => calls.filter((c) => c.path.endsWith('/chunks')).map((c) => JSON.parse(c.body));
  const starts = () => calls.filter((c) => c.path === '/v1/health/samsung-health/archive-imports');

  const defaultChunk = (body: Record<string, unknown>) =>
    body.kind === 'csv' ? CSV_OK(EXERCISE) : FILES_OK(EXERCISE);

  beforeEach(() => {
    jest.clearAllMocks();
    calls = [];
    memory = null;
    integration = CONSENTED;
    chunkHandler = defaultChunk;
    completeHandler = () => json(200, { last_completed_at: '2026-12-17T11:00:00Z' });
    (getResumeStore as jest.Mock).mockImplementation(store);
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
      if (request.method === 'POST' && path.startsWith('/v1/health/samsung-health/archive-imports')) {
        const body = await request.text();
        calls.push({ path, body });
        if (path === '/v1/health/samsung-health/archive-imports') {
          return json(200, { generation: GENERATION });
        }
        if (path === `/v1/health/samsung-health/archive-imports/${GENERATION}/complete`) {
          return completeHandler();
        }
        if (path === `/v1/health/samsung-health/archive-imports/${GENERATION}/chunks`) {
          const parsed = JSON.parse(body) as Record<string, unknown>;
          // Category follows the chunk; the sleep CSV is the second CSV chunk.
          return chunkHandler(parsed, request, chunkCalls().length - 1);
        }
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

  it('sends the chunks in plan order, completes once, shows the result per category and clears the state', async () => {
    const logs = [
      jest.spyOn(console, 'log').mockImplementation(() => {}),
      jest.spyOn(console, 'warn').mockImplementation(() => {}),
      jest.spyOn(console, 'error').mockImplementation(() => {}),
    ];
    chunkHandler = (body) => {
      if (body.kind === 'files') return FILES_OK(EXERCISE);
      return CSV_OK(String(body.csv).startsWith(SLEEP) ? SLEEP : EXERCISE);
    };
    pickAndroid(zip(ZIP_FILES));
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());
    const sent = chunkCalls();
    expect(sent.map((b) => `${b.kind}:${b.category ?? ''}`)).toEqual(['csv:', 'csv:', `files:${EXERCISE}`]);
    expect(sent.every((b) => b.export_id === STAMP)).toBe(true);
    expect(sent[0].csv).toBe(`${EXERCISE},1,2\nheader\n"SECRET ""row""",é\nrow2\n`);
    expect(sent[2].files).toEqual([{ name: 'rec1.json', content: { v: 'SECRETJSON' } }]);
    expect(starts()).toHaveLength(1);
    expect(calls.filter((c) => c.path.endsWith('/complete'))).toHaveLength(1);

    // Exercise: CSV (2/1/0/1) + files (1/0/0/0); sleep: CSV only.
    expect(screen.getByTestId(`integrations-result-${EXERCISE}`).props.children.join('')).toContain(
      'Added: 3 · Updated: 1 · Unchanged: 0 · Skipped: 1',
    );
    expect(screen.getByTestId(`integrations-result-${SLEEP}`).props.children.join('')).toContain('Added: 2');
    expect(memory).toBeNull();
    expect(mockFileCtor).toHaveBeenCalledWith('file:///cache/export.zip');
    expect(mockDelete).toHaveBeenCalledTimes(1);
    for (const spy of logs) {
      expect(JSON.stringify(spy.mock.calls)).not.toMatch(/SECRET/);
    }
  });

  it('reads the picked file on Web without the file system module', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const bytes = zip(ZIP_FILES);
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
    expect(chunkCalls()).toHaveLength(3);
    expect(mockFileCtor).not.toHaveBeenCalled();
  });

  it('rejects a ZIP without importable data, sends nothing and still deletes the copy', async () => {
    pickAndroid(zip({ 'com.samsung.shealth.exercise.weather.1.csv': 'weather' }));
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-error')).toBeTruthy());
    expect(calls).toHaveLength(0);
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it('rejects a file above 300 MiB before reading it', async () => {
    pickAndroid(zip(ZIP_FILES), 300 * 1024 * 1024 + 1);
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-error')).toBeTruthy());
    expect(mockBytes).not.toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(0);
  });

  it('does nothing when the picker is cancelled', async () => {
    getDocument.mockResolvedValue({ canceled: true, assets: null });
    await openAndImport();

    await waitFor(() => expect(getDocument).toHaveBeenCalled());
    expect(screen.queryByTestId('integrations-import-error')).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('shows progress per category and overall while uploading', async () => {
    let release!: () => void;
    chunkHandler = async (body, _request, index) => {
      if (index === 1) await new Promise<void>((resolve) => (release = resolve));
      return defaultChunk(body);
    };
    pickAndroid(zip(ZIP_FILES));
    await openAndImport();

    await waitFor(() =>
      expect(screen.getByTestId('integrations-progress-overall').props.children.join('')).toBe(
        'Importing: 1 of 3 chunks',
      ),
    );
    expect(screen.getByTestId('integrations-progress-overall').props.accessibilityLabel).toBe(
      'Import progress: 1 of 3 chunks',
    );
    expect(screen.getByTestId(`integrations-progress-${EXERCISE}`).props.children.join('')).toBe(
      `${EXERCISE}: 1/2`,
    );
    expect(screen.getByTestId(`integrations-progress-${SLEEP}`).props.children.join('')).toBe(`${SLEEP}: 0/1`);
    expect(screen.getByTestId('integrations-cancel').props.accessibilityLabel).toBe('Cancel import');

    await act(async () => release());
    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());
  });

  it('Cancel aborts the request in flight, keeps the saved chunks, and Import resumes without resending them', async () => {
    let aborted = false;
    chunkHandler = (body, request, index) => {
      if (index !== 1) return defaultChunk(body);
      return new Promise<Response>((_resolve, reject) => {
        request.signal.addEventListener('abort', () => {
          aborted = true;
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    };
    pickAndroid(zip(ZIP_FILES));
    await openAndImport();

    await fireEvent.press(await screen.findByTestId('integrations-cancel'));
    await waitFor(() => expect(screen.getByTestId('integrations-cancelled')).toBeTruthy());
    expect(aborted).toBe(true);
    expect(screen.getByTestId('integrations-progress-overall').props.children.join('')).toBe(
      'Import cancelled: 1 of 3 chunks',
    );
    expect(JSON.parse(memory as string).committed).toEqual([1]);
    expect(calls.some((c) => c.path.endsWith('/complete'))).toBe(false);

    chunkHandler = defaultChunk;
    await fireEvent.press(screen.getByTestId('integrations-import'));
    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());

    // Chunk 1 once; chunk 2 aborted then sent again; chunk 3 once. No new start, no new pick.
    expect(chunkCalls().map((b) => b.kind)).toEqual(['csv', 'csv', 'csv', 'files']);
    expect(starts()).toHaveLength(1);
    expect(getDocument).toHaveBeenCalledTimes(1);
  });

  it('records a response that arrives after Cancel, so that chunk is not sent again', async () => {
    let finish!: () => void;
    chunkHandler = (body, _request, index) =>
      index === 1
        ? new Promise<Response>((resolve) => {
            finish = () => resolve(CSV_OK(SLEEP));
          })
        : defaultChunk(body);
    pickAndroid(zip(ZIP_FILES));
    await openAndImport();

    await fireEvent.press(await screen.findByTestId('integrations-cancel'));
    await act(async () => finish());
    await waitFor(() => expect(screen.getByTestId('integrations-cancelled')).toBeTruthy());
    expect(JSON.parse(memory as string).committed).toEqual([1, 2]);

    await fireEvent.press(screen.getByTestId('integrations-import'));
    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());
    expect(chunkCalls().map((b) => b.kind)).toEqual(['csv', 'csv', 'files']);
  });

  it('shows the cancelled notice, not an error, when Cancel lands during the start request', async () => {
    const fetchMock = globalThis.fetch as jest.Mock;
    const inner = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((input: Request) => {
      if (new URL(input.url).pathname === '/v1/health/samsung-health/archive-imports') {
        return new Promise<Response>((_resolve, reject) => {
          input.signal.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }
      return inner(input);
    });
    pickAndroid(zip(ZIP_FILES));
    await openAndImport();

    await fireEvent.press(await screen.findByTestId('integrations-cancel'));
    await waitFor(() => expect(screen.getByTestId('integrations-cancelled')).toBeTruthy());
    expect(screen.queryByTestId('integrations-import-error')).toBeNull();
    expect(chunkCalls()).toHaveLength(0);
  });

  it('resumes from the first missing chunk after a restart with the saved generation', async () => {
    const bytes = zip(ZIP_FILES);
    const plan = buildChunkPlan(bytes);
    const key = resumeKey({ zipSize: bytes.length, entryCount: plan.entryCount, exportStamp: plan.exportStamp });
    let saved = newResumeState(key, GENERATION, CHUNK_LIMITS_VERSION);
    saved = { ...saved, committed: [1, 2], counts: { [EXERCISE]: { added: 5, updated: 0, unchanged: 0, skipped: 0 } } };
    memory = JSON.stringify(saved);
    pickAndroid(bytes);
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());
    expect(chunkCalls().map((b) => b.kind)).toEqual(['files']);
    expect(starts()).toHaveLength(0);
    expect(screen.getByTestId(`integrations-result-${EXERCISE}`).props.children.join('')).toContain(
      'Added: 6',
    );
  });

  it('ignores resume state saved for another ZIP', async () => {
    memory = JSON.stringify({
      ...newResumeState('1:1:other', GENERATION, CHUNK_LIMITS_VERSION),
      committed: [1, 2, 3],
    });
    pickAndroid(zip(ZIP_FILES));
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());
    expect(chunkCalls()).toHaveLength(3);
    expect(starts()).toHaveLength(1);
  });

  it('stops on 409, clears the state and does not start a new import by itself', async () => {
    chunkHandler = (body, _request, index) =>
      index === 1
        ? json(409, { error: { code: 'import_superseded', message: 'Superseded.', details: null } })
        : defaultChunk(body);
    pickAndroid(zip(ZIP_FILES));
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-superseded')).toBeTruthy());
    expect(chunkCalls()).toHaveLength(2);
    expect(starts()).toHaveLength(1);
    expect(calls.some((c) => c.path.endsWith('/complete'))).toBe(false);
    expect(memory).toBeNull();
    await act(async () => {});
    expect(starts()).toHaveLength(1);
    expect(getDocument).toHaveBeenCalledTimes(1);
  });

  it('keeps the saved chunks on failure and Retry sends only the missing ones', async () => {
    let failOnce = true;
    chunkHandler = (body, _request, index) => {
      if (index === 1 && failOnce) {
        failOnce = false;
        return json(503, { error: { code: 'x', message: 'Import offline.', details: null } });
      }
      return defaultChunk(body);
    };
    pickAndroid(zip(ZIP_FILES));
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-error')).toBeTruthy());
    expect(JSON.parse(memory as string).committed).toEqual([1]);
    await fireEvent.press(screen.getByTestId('integrations-import-error-retry'));

    await waitFor(() => expect(screen.getByTestId('integrations-import-result')).toBeTruthy());
    expect(chunkCalls().map((b) => b.kind)).toEqual(['csv', 'csv', 'csv', 'files']);
    expect(starts()).toHaveLength(1);
    expect(getDocument).toHaveBeenCalledTimes(1);
  });

  it('asks for consent on a 403 chunk without leaking the response body', async () => {
    chunkHandler = () =>
      json(403, { error: { code: 'health_consent_required', message: 'Consent first.', details: null } });
    pickAndroid(zip(ZIP_FILES));
    await openAndImport();

    await waitFor(() => expect(screen.getByTestId('integrations-import-error')).toBeTruthy());
    expect(screen.getByText('Accept the health data consent before importing.')).toBeTruthy();
  });

  it('refreshes the entry after an import and enables Delete', async () => {
    pickAndroid(zip(ZIP_FILES));
    await render(
      <Providers>
        <IntegrationsScreen />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('integrations-empty')).toBeTruthy());
    expect(screen.getByTestId('integrations-delete').props.accessibilityState.disabled).toBe(true);

    integration = {
      ...CONSENTED,
      last_import_at: '2026-12-17T11:00:00Z',
      external_activity_count: 6,
      archived_record_count: 1234,
    };
    await fireEvent.press(screen.getByTestId('integrations-import'));

    await waitFor(() => expect(screen.queryByTestId('integrations-empty')).toBeNull());
    expect(screen.getByTestId('integrations-count').props.children.join('')).toContain('6');
    expect(screen.getByTestId('integrations-archived-count').props.children.join('')).toContain('1234');
    expect(screen.getByTestId('integrations-delete').props.accessibilityState.disabled).toBe(false);
  });

  it('continues the import after consent on native, and not on Web', async () => {
    let refocus!: () => void;
    (useFocusEffect as jest.Mock).mockImplementation((effect: () => void) => {
      refocus = effect;
      useEffect(effect, [effect]);
    });
    integration = { ...CONSENTED, consented_at: null };
    pickAndroid(zip(ZIP_FILES));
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
    await waitFor(() => expect(chunkCalls()).toHaveLength(3));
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
