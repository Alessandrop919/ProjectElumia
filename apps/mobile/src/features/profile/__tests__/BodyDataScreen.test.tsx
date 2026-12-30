import type { BodyDataResponse, MeResponse } from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { BodyDataScreen } from '@/features/profile/BodyDataScreen';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { ICON_PATHS } from '@/ui/primitives/Icon';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const EMPTY_BODY: BodyDataResponse = {
  weight_kg: null,
  height_cm: null,
  birth_year: null,
  sex: null,
  activity_level: null,
  goal: null,
  updated_at: null,
};

const SAVED_BODY: BodyDataResponse = {
  weight_kg: 72.5,
  height_cm: 175.3,
  birth_year: 1992,
  sex: 'female',
  activity_level: 'moderately_active',
  goal: 'maintain',
  updated_at: '2026-12-30T08:00:00Z',
};

function makeMe(unitSystem: 'metric' | 'imperial'): MeResponse {
  return {
    user_id: '11111111-1111-1111-1111-111111111111',
    onboarding_state: 'completed',
    profile: {
      display_name: 'Ada Lovelace',
      locale: 'en-US',
      timezone: 'UTC',
      unit_system: unitSystem,
      avatar_url: '',
      theme_mode: 'system',
      dark_theme: 'umbra',
      light_theme: 'aphelion',
      created_at: '2026-12-12T00:00:00Z',
      updated_at: '2026-12-12T00:00:00Z',
    },
  };
}

function json(status: number, body: unknown): Response {
  const payload = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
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

describe('BodyDataScreen', () => {
  const originalFetch = globalThis.fetch;
  let calls: { method: string; path: string; body: unknown }[];
  let back: jest.Mock;
  let replace: jest.Mock;
  let canGoBack: jest.Mock;

  function mockApi(
    unitSystem: 'metric' | 'imperial',
    handler: (call: { method: string; path: string; body: unknown }) => Response | Promise<Response>,
  ) {
    globalThis.fetch = jest.fn(async (input: string | Request, init?: RequestInit) => {
      const request = typeof input === 'string' ? null : input;
      const url = new URL(request ? request.url : (input as string));
      const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
      if (url.pathname === '/v1/me') {
        return json(200, makeMe(unitSystem));
      }
      let parsedBody: unknown = null;
      if (request && method !== 'GET') {
        const raw = await request.clone().text();
        parsedBody = raw ? JSON.parse(raw) : null;
      } else if (typeof init?.body === 'string') {
        parsedBody = JSON.parse(init.body);
      }
      const call = { method, path: url.pathname, body: parsedBody };
      calls.push(call);
      return handler(call);
    }) as unknown as typeof fetch;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    calls = [];
    back = jest.fn();
    replace = jest.fn();
    canGoBack = jest.fn(() => true);
    (useRouter as jest.Mock).mockReturnValue({
      push: jest.fn(),
      replace,
      back,
      canGoBack,
    });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: {
        session: {
          access_token: 'token',
          user: { id: '11111111-1111-1111-1111-111111111111' },
        } as unknown as Session,
      },
      error: null,
    });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('shows loading skeleton while initial fetch is pending', async () => {
    mockApi('metric', () => new Promise<Response>(() => {}));
    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    expect(screen.getByTestId('body-data-loading')).toBeTruthy();
    expect(screen.queryByTestId('body-weight-input')).toBeNull();
  });

  it('shows load error and retries on demand', async () => {
    let attempt = 0;
    mockApi('metric', () => {
      attempt += 1;
      if (attempt === 1) {
        return json(503, { error: { code: 'unavailable', message: 'Service unavailable.' } });
      }
      return json(200, EMPTY_BODY);
    });

    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-data-load-error')).toBeTruthy());
    expect(screen.getByTestId('body-data-load-error')).toHaveTextContent(/Service unavailable\./);

    await fireEvent.press(screen.getByTestId('body-data-load-error-retry'));
    await waitFor(() => expect(screen.getByTestId('body-weight-input')).toBeTruthy());
  });

  it('displays required privacy, optionality, activity note, and sex options', async () => {
    mockApi('metric', () => json(200, EMPTY_BODY));
    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-data-privacy-note')).toBeTruthy());
    const privacy = screen.getByTestId('body-data-privacy-note');
    expect(privacy).toHaveTextContent(/private to you/i);
    expect(privacy).toHaveTextContent(/suggest daily nutrition targets/i);
    expect(privacy).toHaveTextContent(/estimate workout calories burned/i);
    expect(privacy).toHaveTextContent(/every field is optional/i);
    expect(privacy).toHaveTextContent(/does not modify your existing nutrition targets/i);

    expect(screen.getByTestId('body-activity-note')).toHaveTextContent(
      /already includes regular workouts/i,
    );

    expect(screen.getByTestId('body-sex-female')).toBeTruthy();
    expect(screen.getByTestId('body-sex-male')).toBeTruthy();
    expect(screen.getByTestId('body-sex-prefer_not_to_say')).toBeTruthy();
  });

  it('draws a decorative icon beside each choice group', async () => {
    mockApi('metric', () => json(200, EMPTY_BODY));
    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    for (const [testID, icon] of [
      ['body-sex-group', 'me'],
      ['body-activity-group', 'steps'],
      ['body-goal-group', 'targets'],
    ] as const) {
      const group = await screen.findByTestId(testID);
      expect(group.queryAll((node) => node.props.d === ICON_PATHS[icon])).toHaveLength(1);
    }
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('populates saved data in imperial units and clears individual fields cleanly', async () => {
    mockApi('imperial', ({ method, body }) => {
      if (method === 'PUT') {
        return json(200, { ...(body as object), updated_at: null });
      }
      return json(200, SAVED_BODY);
    });

    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-weight-input')).toBeTruthy());
    expect(screen.getByTestId('body-weight-input')).toHaveProp('value', '159.8');
    expect(screen.getByTestId('body-height-ft-input')).toHaveProp('value', '5');
    expect(screen.getByTestId('body-height-in-input')).toHaveProp('value', '9');
    expect(screen.getByTestId('body-birth-year-input')).toHaveProp('value', '1992');
    expect(screen.getByTestId('body-sex-female')).toBeChecked();
    expect(screen.getByTestId('body-activity-moderately_active')).toBeChecked();
    expect(screen.getByTestId('body-goal-maintain')).toBeChecked();

    await fireEvent.press(screen.getByTestId('body-weight-input-clear'));
    await fireEvent.press(screen.getByTestId('body-sex-clear'));
    await fireEvent.press(screen.getByTestId('body-activity-clear'));
    await fireEvent.press(screen.getByTestId('body-goal-clear'));

    expect(screen.getByTestId('body-weight-input')).toHaveProp('value', '');
    expect(screen.getByTestId('body-sex-female')).not.toBeChecked();
    expect(screen.getByTestId('body-activity-moderately_active')).not.toBeChecked();
    expect(screen.getByTestId('body-goal-maintain')).not.toBeChecked();

    await fireEvent.press(screen.getByTestId('body-data-save-button'));
    await waitFor(() => expect(screen.getByTestId('body-data-save-success')).toBeTruthy());

    const putCall = calls.find((call) => call.method === 'PUT');
    expect(putCall?.body).toEqual({
      weight_kg: null,
      height_cm: 175.3,
      birth_year: 1992,
      sex: null,
      activity_level: null,
      goal: null,
    });
  });

  it('keeps everything the user typed when save fails with API or field errors', async () => {
    mockApi('metric', ({ method }) => {
      if (method === 'PUT') {
        return json(422, {
          error: {
            code: 'validation_error',
            message: 'Request validation failed.',
            details: [{ loc: ['body', 'birth_year'], msg: 'birth_year must not be in the future.' }],
          },
        });
      }
      return json(200, EMPTY_BODY);
    });

    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-weight-input')).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '74,25');
    await fireEvent.changeText(screen.getByTestId('body-height-cm-input'), '180,5');
    await fireEvent.changeText(screen.getByTestId('body-birth-year-input'), '1994');
    await fireEvent.press(screen.getByTestId('body-sex-prefer_not_to_say'));
    await fireEvent.press(screen.getByTestId('body-activity-very_active'));
    await fireEvent.press(screen.getByTestId('body-goal-gain'));

    await fireEvent.press(screen.getByTestId('body-data-save-button'));

    await waitFor(() => expect(screen.getByTestId('body-data-save-error')).toBeTruthy());
    expect(screen.getByTestId('body-data-save-error')).toHaveTextContent(
      /Request validation failed\./,
    );
    expect(screen.getByTestId('body-birth-year-input-error')).toHaveTextContent(
      'birth_year must not be in the future.',
    );

    expect(screen.getByTestId('body-weight-input')).toHaveProp('value', '74,25');
    expect(screen.getByTestId('body-height-cm-input')).toHaveProp('value', '180,5');
    expect(screen.getByTestId('body-birth-year-input')).toHaveProp('value', '1994');
    expect(screen.getByTestId('body-sex-prefer_not_to_say')).toBeChecked();
    expect(screen.getByTestId('body-activity-very_active')).toBeChecked();
    expect(screen.getByTestId('body-goal-gain')).toBeChecked();
  });

  it('blocks invalid client-side input without issuing PUT and keeps typed values', async () => {
    mockApi('metric', () => json(200, EMPTY_BODY));

    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-weight-input')).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '19.99');
    await fireEvent.press(screen.getByTestId('body-data-save-button'));

    expect(screen.getByTestId('body-weight-input-error')).toHaveTextContent(
      'Enter weight between 20.00 and 350.00 kg.',
    );
    expect(screen.getByTestId('body-weight-input')).toHaveProp('value', '19.99');
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('navigates back to profile when pressing back', async () => {
    mockApi('metric', () => json(200, EMPTY_BODY));
    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-data-back')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('body-data-back'));
    expect(back).toHaveBeenCalledTimes(1);

    canGoBack.mockReturnValue(false);
    await fireEvent.press(screen.getByTestId('body-data-back'));
    expect(replace).toHaveBeenCalledWith('/(app)/profile');
  });

  it('hides delete action when no saved body data exists, even with unsaved drafts', async () => {
    mockApi('metric', () => json(200, EMPTY_BODY));
    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-weight-input')).toBeTruthy());
    expect(screen.queryByTestId('body-data-delete-button')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '70.5');
    await fireEvent.press(screen.getByTestId('body-sex-male'));
    await fireEvent.press(screen.getByTestId('body-goal-maintain'));

    expect(screen.queryByTestId('body-data-delete-button')).toBeNull();
  });

  it('shows delete action once saved data exists and hides it again when saving all-cleared values', async () => {
    mockApi('metric', ({ method, body }) => {
      if (method === 'PUT') {
        return json(200, { ...(body as object), updated_at: null });
      }
      return json(200, EMPTY_BODY);
    });

    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-weight-input')).toBeTruthy());
    expect(screen.queryByTestId('body-data-delete-button')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('body-weight-input'), '70');
    await fireEvent.press(screen.getByTestId('body-data-save-button'));
    await waitFor(() => expect(screen.getByTestId('body-data-delete-button')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('body-weight-input-clear'));
    await fireEvent.press(screen.getByTestId('body-data-save-button'));
    await waitFor(() => expect(screen.queryByTestId('body-data-delete-button')).toBeNull());
  });

  it('keeps data intact and skips API when delete dialog is cancelled', async () => {
    mockApi('metric', () => json(200, SAVED_BODY));
    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-data-delete-button')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('body-data-delete-button'));

    const dialog = screen.getByTestId('body-data-delete-dialog');
    expect(dialog).toHaveProp('visible', true);
    expect(dialog).toHaveTextContent(/in one step/i);
    expect(dialog).toHaveTextContent(/nutrition targets/i);

    await fireEvent.press(screen.getByTestId('body-data-delete-dialog-cancel'));

    expect(screen.queryByTestId('body-data-delete-dialog')).toBeNull();
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    expect(screen.getByTestId('body-weight-input')).toHaveProp('value', '72.5');
    expect(screen.getByTestId('body-sex-female')).toBeChecked();
    expect(screen.getByTestId('body-data-delete-button')).toBeTruthy();
  });

  it('deletes all body data on confirm, disables controls while pending, clears form, and hides delete button', async () => {
    let resolveDelete!: (response: Response) => void;
    mockApi('metric', ({ method }) => {
      if (method === 'DELETE') {
        return new Promise<Response>((resolve) => {
          resolveDelete = resolve;
        });
      }
      return json(200, SAVED_BODY);
    });

    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-data-delete-button')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('body-data-delete-button'));
    await fireEvent.press(screen.getByTestId('body-data-delete-dialog-confirm'));

    expect(screen.queryByTestId('body-data-delete-dialog')).toBeNull();
    expect(screen.getByTestId('body-data-delete-button')).toBeDisabled();
    expect(screen.getByTestId('body-data-delete-button')).toHaveProp('accessibilityState', {
      busy: true,
      disabled: true,
    });
    expect(screen.getByTestId('body-data-save-button')).toBeDisabled();
    expect(screen.getByTestId('body-data-back')).toBeDisabled();
    expect(screen.getByTestId('body-weight-input')).toHaveProp('editable', false);

    await act(async () => {
      resolveDelete({
        ok: true,
        status: 204,
        headers: { get: () => null },
        text: async () => '',
      } as unknown as Response);
    });

    await waitFor(() => expect(screen.getByTestId('body-data-delete-success')).toBeTruthy());
    expect(calls.filter((call) => call.method === 'DELETE' && call.path === '/v1/me/body')).toHaveLength(1);
    expect(screen.queryByTestId('body-data-delete-button')).toBeNull();
    expect(screen.getByTestId('body-weight-input')).toHaveProp('value', '');
    expect(screen.getByTestId('body-height-cm-input')).toHaveProp('value', '');
    expect(screen.getByTestId('body-birth-year-input')).toHaveProp('value', '');
    expect(screen.getByTestId('body-sex-female')).not.toBeChecked();
    expect(screen.getByTestId('body-activity-moderately_active')).not.toBeChecked();
    expect(screen.getByTestId('body-goal-maintain')).not.toBeChecked();
  });

  it('shows error banner and preserves existing data when deletion fails', async () => {
    mockApi('metric', ({ method }) => {
      if (method === 'DELETE') {
        return json(503, { error: { code: 'unavailable', message: 'Delete unavailable.' } });
      }
      return json(200, SAVED_BODY);
    });

    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-data-delete-button')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('body-data-delete-button'));
    await fireEvent.press(screen.getByTestId('body-data-delete-dialog-confirm'));

    await waitFor(() => expect(screen.getByTestId('body-data-delete-error')).toBeTruthy());
    expect(screen.getByTestId('body-data-delete-error')).toHaveTextContent(/Delete unavailable\./);
    expect(screen.queryByTestId('body-data-delete-dialog')).toBeNull();
    expect(screen.getByTestId('body-weight-input')).toHaveProp('value', '72.5');
    expect(screen.getByTestId('body-sex-female')).toBeChecked();
    expect(screen.getByTestId('body-data-delete-button')).toBeTruthy();
  });

  it('handles 401 silently on delete without showing delete error banner', async () => {
    mockApi('metric', ({ method }) => {
      if (method === 'DELETE') {
        return json(401, { error: { code: 'unauthorized', message: 'Unauthorized.' } });
      }
      return json(200, SAVED_BODY);
    });

    await render(
      <Providers>
        <BodyDataScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('body-data-delete-button')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('body-data-delete-button'));
    await fireEvent.press(screen.getByTestId('body-data-delete-dialog-confirm'));

    await waitFor(() =>
      expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1),
    );
    expect(screen.queryByTestId('body-data-delete-error')).toBeNull();
    expect(screen.getByTestId('body-weight-input')).toHaveProp('value', '72.5');
    expect(screen.getByTestId('body-data-delete-button')).toBeTruthy();
  });
});
