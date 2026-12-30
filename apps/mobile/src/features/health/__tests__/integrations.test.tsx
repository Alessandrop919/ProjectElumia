import type { MeResponse, SamsungHealthIntegrationResponse } from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileScreen from '@/app/(app)/profile';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ConsentScreen } from '@/features/health/ConsentScreen';
import { IntegrationsScreen } from '@/features/health/IntegrationsScreen';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { ICON_PATHS } from '@/ui/primitives/Icon';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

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

const EMPTY: SamsungHealthIntegrationResponse = {
  consented_at: null,
  last_import_at: null,
  external_activity_count: 0,
  archived_record_count: 0,
};
const IMPORTED: SamsungHealthIntegrationResponse = {
  consented_at: '2026-12-17T10:00:00Z',
  last_import_at: '2026-12-17T10:05:00Z',
  external_activity_count: 42,
  archived_record_count: 0,
};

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

function Providers({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('Integrations and consent', () => {
  const originalFetch = globalThis.fetch;
  let calls: { method: string; path: string }[];
  let push: jest.Mock;
  let back: jest.Mock;

  function mockApi(
    handler: (call: { method: string; path: string }) => Response | Promise<Response>,
  ) {
    globalThis.fetch = jest.fn(async (input: string | Request, init?: RequestInit) => {
      const request = typeof input === 'string' ? null : input;
      const url = new URL(request ? request.url : (input as string));
      const call = {
        method: (request?.method ?? init?.method ?? 'GET').toUpperCase(),
        path: url.pathname,
      };
      if (call.path === '/v1/me') {
        return json(200, ME);
      }
      calls.push(call);
      return handler(call);
    }) as unknown as typeof fetch;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    calls = [];
    push = jest.fn();
    back = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({ push, replace: jest.fn(), back });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: {
        session: { access_token: 'token', user: { id: ME.user_id } } as unknown as Session,
      },
      error: null,
    });
    jest.replaceProperty(Platform, 'OS', 'android');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  const renderScreen = async (element: ReactNode) => {
    await render(<Providers>{element}</Providers>);
  };

  it('shows the loading state while the request is pending', async () => {
    mockApi(() => new Promise<Response>(() => {}));
    await renderScreen(<IntegrationsScreen />);

    expect(screen.getByTestId('integrations-loading')).toBeTruthy();
    expect(screen.queryByTestId('integrations-samsung-card')).toBeNull();
  });

  it('shows the empty state', async () => {
    mockApi(() => json(200, EMPTY));
    await renderScreen(<IntegrationsScreen />);

    await waitFor(() => expect(screen.getByTestId('integrations-empty')).toBeTruthy());
    expect(screen.getByTestId('integrations-count')).toHaveTextContent('0');
    expect(screen.getByTestId('integrations-consent-tag-text')).toHaveTextContent('Consent not given');
  });

  it('shows the imported state with consent, last import and count', async () => {
    mockApi(() => json(200, IMPORTED));
    await renderScreen(<IntegrationsScreen />);

    await waitFor(() => expect(screen.getByTestId('integrations-samsung-card')).toBeTruthy());
    expect(screen.queryByTestId('integrations-empty')).toBeNull();
    expect(screen.getByTestId('integrations-consent-tag-text')).toHaveTextContent('Consent given');
    expect(screen.getByTestId('integrations-count')).toHaveTextContent('42');
  });

  it('shows the archived record count and last import time, and is not empty with only an archive', async () => {
    mockApi(() =>
      json(200, {
        ...IMPORTED,
        external_activity_count: 0,
        archived_record_count: 1234,
        last_import_at: '2026-12-17T10:05:00Z',
      }),
    );
    await renderScreen(<IntegrationsScreen />);

    await waitFor(() => expect(screen.getByTestId('integrations-archived-count')).toBeTruthy());
    expect(screen.getByTestId('integrations-archived-count')).toHaveTextContent('1,234');
    expect(screen.getByTestId('integrations-last-import')).toHaveTextContent(/^17 \w+ 2026 · \d\d:05$/);
    expect(screen.queryByTestId('integrations-empty')).toBeNull();
  });

  it('shows a retryable error', async () => {
    let attempts = 0;
    mockApi(() => {
      attempts += 1;
      return attempts === 1
        ? json(503, { error: { code: 'x', message: 'Offline.', details: null } })
        : json(200, EMPTY);
    });
    await renderScreen(<IntegrationsScreen />);

    await waitFor(() => expect(screen.getByTestId('integrations-error')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('integrations-error-retry'));
    await waitFor(() => expect(screen.getByTestId('integrations-empty')).toBeTruthy());
    expect(screen.queryByTestId('integrations-error')).toBeNull();
  });

  it('opens the consent screen before any import when consent is missing', async () => {
    mockApi(() => json(200, EMPTY));
    await renderScreen(<IntegrationsScreen />);
    await waitFor(() => expect(screen.getByTestId('integrations-import')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('integrations-import'));

    expect(push).toHaveBeenCalledWith('/(app)/profile/integrations/consent');
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('hides Import on iOS and shows the note', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    mockApi(() => json(200, IMPORTED));
    await renderScreen(<IntegrationsScreen />);

    await waitFor(() => expect(screen.getByTestId('integrations-ios-note')).toBeTruthy());
    expect(screen.queryByTestId('integrations-import')).toBeNull();
  });

  it('shows the version 2 consent text', async () => {
    mockApi(() => json(200, EMPTY));
    await renderScreen(<ConsentScreen />);

    for (const paragraph of [
      'Health data consent',
      'Elumia stores a copy of the health data in your Samsung Health export in a private archive linked to your account: workouts with their GPS routes and heart rate, heart rate, sleep and snoring, heart rate variability, blood oxygen, breathing rate, skin temperature, stress, steps and movement, food and nutrition, and any other health category in the export, with the original records.',
      'Elumia uses this data to show your workouts and to calculate the Recovery score in your Weekly Briefing. Other users cannot see it.',
      'Elumia does not store the export file, app settings, badges, social data, reports, food favorites, your Samsung Health profile, ECG, or Health Monitor data.',
      'You can delete everything you imported at any time with Delete imported data in Profile, Integrations. Your Elumia workouts are not affected. Without this consent nothing is imported, and the rest of Elumia works as usual.',
    ]) {
      expect(screen.getByText(paragraph)).toBeTruthy();
    }
    expect(screen.getByText('Accept')).toBeTruthy();
    expect(screen.getByText('Cancel')).toBeTruthy();
  });

  it('accepts consent once and returns; Cancel changes nothing', async () => {
    mockApi(() => json(200, { consented_at: '2026-12-17T10:00:00Z' }));
    await renderScreen(<ConsentScreen />);

    await fireEvent.press(screen.getByTestId('health-consent-cancel'));
    expect(back).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(0);

    await fireEvent.press(screen.getByTestId('health-consent-accept'));
    await waitFor(() => expect(back).toHaveBeenCalledTimes(2));
    expect(calls).toEqual([{ method: 'PUT', path: '/v1/health/consent' }]);
    const [request] = (globalThis.fetch as jest.Mock).mock.calls
      .map(([input]) => input as Request)
      .filter((input) => input.url.endsWith('/v1/health/consent'));
    expect(JSON.parse(await request.text())).toEqual({ version: 2 });
  });

  it('keeps the consent screen and offers Retry when saving fails', async () => {
    mockApi(() => json(503, { error: { code: 'x', message: 'Offline.', details: null } }));
    await renderScreen(<ConsentScreen />);

    await fireEvent.press(screen.getByTestId('health-consent-accept'));
    await waitFor(() => expect(screen.getByTestId('health-consent-error')).toBeTruthy());
    expect(back).not.toHaveBeenCalled();
  });

  it('confirms before deleting imported data, then refreshes', async () => {
    let deleted = false;
    mockApi(({ method }) => {
      if (method === 'DELETE') {
        deleted = true;
        return json(204);
      }
      return json(200, deleted ? { ...IMPORTED, last_import_at: null, external_activity_count: 0 } : IMPORTED);
    });
    await renderScreen(<IntegrationsScreen />);
    await waitFor(() => expect(screen.getByTestId('integrations-delete')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('integrations-delete'));
    await fireEvent.press(screen.getByTestId('integrations-delete-confirm-cancel'));
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);

    await fireEvent.press(screen.getByTestId('integrations-delete'));
    await fireEvent.press(screen.getByTestId('integrations-delete-confirm-confirm'));

    await waitFor(() => expect(screen.getByTestId('integrations-empty')).toBeTruthy());
    expect(calls.filter((call) => call.method === 'DELETE')).toEqual([
      { method: 'DELETE', path: '/v1/health/data' },
    ]);
  });

  it('keeps the data and shows a dismissible error when a delete fails', async () => {
    mockApi(({ method }) =>
      method === 'DELETE'
        ? json(503, { error: { code: 'x', message: 'Offline.', details: null } })
        : json(200, IMPORTED),
    );
    await renderScreen(<IntegrationsScreen />);

    await fireEvent.press(await screen.findByTestId('integrations-delete'));
    await fireEvent.press(screen.getByTestId('integrations-delete-confirm-confirm'));

    await waitFor(() =>
      expect(screen.getByTestId('integrations-delete-error-message')).toHaveTextContent('Offline.'),
    );
    expect(screen.getByTestId('integrations-count')).toHaveTextContent('42');

    await fireEvent.press(screen.getByTestId('integrations-delete-error-dismiss'));
    expect(screen.queryByTestId('integrations-delete-error')).toBeNull();
  });

  it('draws a decorative icon beside the Samsung Health heading', async () => {
    mockApi(() => json(200, IMPORTED));
    await renderScreen(<IntegrationsScreen />);

    const heading = (await screen.findByRole('header', { name: 'Samsung Health' })).parent!;
    expect(heading.queryAll((node) => node.props.d === ICON_PATHS.integrations)).toHaveLength(1);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('draws one decorative icon beside each Profile row and group', async () => {
    mockApi(() => json(200, EMPTY));
    await renderScreen(<ProfileScreen />);

    for (const [testID, name, icon] of [
      ['profile-body-data-button', 'Body Data', 'bodyData'],
      ['profile-integrations-button', 'Integrations', 'integrations'],
    ] as const) {
      const row = await screen.findByTestId(testID);
      expect(row).toHaveAccessibleName(name);
      expect(row.queryAll((node) => node.props.d === ICON_PATHS[icon])).toHaveLength(1);
    }
    const appearance = screen.getByRole('header', { name: 'Appearance' }).parent!;
    expect(appearance.queryAll((node) => node.props.d === ICON_PATHS.sun)).toHaveLength(1);
    expect(screen.queryByRole('img', { name: /Body Data|Integrations|Appearance/ })).toBeNull();
  });

  it('adds an Integrations entry to the Profile screen', async () => {
    mockApi(() => json(200, EMPTY));
    await renderScreen(<ProfileScreen />);

    await fireEvent.press(await screen.findByTestId('profile-integrations-button'));
    expect(push).toHaveBeenCalledWith('/(app)/profile/integrations');
  });
});
