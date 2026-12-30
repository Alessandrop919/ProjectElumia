import type {
  NutritionTargetsEnvelopeResponse,
  NutritionTargetsResponse,
  NutritionTargetsSuggestionResponse,
  SuggestedNutritionTargets,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import NutritionTargetsScreen from '@/app/(app)/nutrition/targets';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const INITIAL_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const CALORIES_ERROR = 'Enter whole calories between 500 and 15,000 kcal.';
const PROTEIN_ERROR = 'Enter protein between 0 and 2,000 g (max 1 decimal).';
const CARBS_ERROR = 'Enter carbs between 0 and 2,000 g (max 1 decimal).';
const FAT_ERROR = 'Enter fat between 0 and 2,000 g (max 1 decimal).';

function makeJsonResponse(status: number, body: unknown): Response {
  const payload = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' ? 'application/json' : null,
    },
    text: async () => payload,
    json: async () => body,
  } as unknown as Response;
}

function makeSuggestion(
  overrides: Partial<SuggestedNutritionTargets> = {},
): SuggestedNutritionTargets {
  return {
    calories_kcal: 2350,
    protein_g: 176,
    carbs_g: 264,
    fat_g: 65,
    bmr_kcal: 1800,
    tdee_kcal: 2790,
    activity_level: 'moderately_active',
    activity_multiplier: 1.55,
    goal: 'lose',
    goal_delta_kcal: -500,
    protein_pct: 30,
    carbs_pct: 45,
    fat_pct: 25,
    sex_averaged: false,
    calorie_floor_applied: false,
    calorie_floor_kcal: 1500,
    ...overrides,
  };
}

function makeTargets(overrides: Partial<NutritionTargetsResponse> = {}): NutritionTargetsResponse {
  return {
    calories_kcal: 2000,
    protein_g: 150,
    carbs_g: 220,
    fat_g: 65,
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
  };
}

function TestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>{children}</ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('(app)/nutrition/targets', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockNavigate: jest.Mock;
  let mockReplace: jest.Mock;
  let mockBack: jest.Mock;
  let mockCanGoBack: jest.Mock;
  let savedBodies: unknown[];

  beforeEach(async () => {
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    savedBodies = [];
    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    mockNavigate = jest.fn();
    mockReplace = jest.fn();
    mockBack = jest.fn();
    mockCanGoBack = jest.fn(() => true);

    (useRouter as jest.Mock).mockReturnValue({
      push: jest.fn(),
      replace: mockReplace,
      navigate: mockNavigate,
      back: mockBack,
      dismissAll: jest.fn(),
      canGoBack: mockCanGoBack,
    });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: { access_token: 'mock-access-token' } },
      error: null,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  function mockDefaultTargets(targets: NutritionTargetsResponse | null = makeTargets()) {
    mockFetch.mockImplementation(async (input: string | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.url;
      const method = (
        init?.method ?? (typeof input === 'string' ? 'GET' : input.method)
      ).toUpperCase();
      if (url.endsWith('/v1/nutrition/targets/suggestion') && method === 'GET') {
        const suggestionResponse: NutritionTargetsSuggestionResponse = {
          status: 'missing_data',
          missing_fields: ['weight_kg'],
          suggestion: null,
        };
        return makeJsonResponse(200, suggestionResponse);
      }
      if (url.endsWith('/v1/nutrition/targets') && method === 'GET') {
        const envelope: NutritionTargetsEnvelopeResponse = {
          configured: targets !== null,
          targets,
        };
        return makeJsonResponse(200, envelope);
      }
      if (url.endsWith('/v1/nutrition/targets') && method === 'PUT') {
        const rawBody =
          typeof input === 'string'
            ? String(init?.body ?? '{}')
            : await input.clone().text();
        const parsed = JSON.parse(rawBody);
        savedBodies.push(parsed);
        return makeJsonResponse(200, makeTargets(parsed as Partial<NutritionTargetsResponse>));
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });
  }

  async function renderLoadedTargets(targets: NutritionTargetsResponse | null = makeTargets()) {
    mockDefaultTargets(targets);
    await render(
      <TestProviders>
        <NutritionTargetsScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('targets-calories-input')).toBeOnTheScreen();
    });
  }

  it('shows skeleton while loading, renders First Light header without Observatory telemetry, and populates targets', async () => {
    let resolveTargets!: (value: Response) => void;
    mockFetch.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveTargets = resolve;
        }),
    );

    await render(
      <TestProviders>
        <NutritionTargetsScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(resolveTargets).toBeDefined();
    });
    expect(screen.getByTestId('nutrition-targets-loading')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Daily Targets' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back to nutrition' })).toBe(
      screen.getByTestId('targets-back-button'),
    );
    expect(screen.queryByTestId('nutrition-targets-card')).toBeNull();
    expect(screen.queryByText(/NUT\.00|NUTRITION \/\/ TARGETS|CONFIGURED|UNCONFIGURED/)).toBeNull();

    await act(async () => {
      resolveTargets(
        makeJsonResponse(200, {
          configured: true,
          targets: makeTargets({ calories_kcal: 2100, protein_g: 160, carbs_g: 200, fat_g: 60 }),
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('targets-calories-input').props.value).toBe('2100');
    });
    expect(screen.queryByTestId('nutrition-targets-loading')).toBeNull();
    expect(screen.getByTestId('targets-protein-input').props.value).toBe('160');
    expect(screen.getByTestId('targets-carbs-input').props.value).toBe('200');
    expect(screen.getByTestId('targets-fat-input').props.value).toBe('60');
  });

  it.each([
    [
      'calories min (500)',
      { calories: '500', protein: '150', carbs: '220', fat: '65' },
      { calories_kcal: 500, protein_g: 150, carbs_g: 220, fat_g: 65 },
    ],
    [
      'calories max (15000)',
      { calories: '15000', protein: '150', carbs: '220', fat: '65' },
      { calories_kcal: 15000, protein_g: 150, carbs_g: 220, fat_g: 65 },
    ],
    [
      'macros min (0) and comma 1 decimal',
      { calories: '2250', protein: '0', carbs: '0,0', fat: '0.5' },
      { calories_kcal: 2250, protein_g: 0, carbs_g: 0, fat_g: 0.5 },
    ],
    [
      'macros max (2000) and comma decimals',
      { calories: '2250', protein: '2000', carbs: '2000.0', fat: '65,5' },
      { calories_kcal: 2250, protein_g: 2000, carbs_g: 2000, fat_g: 65.5 },
    ],
  ])('saves valid exact boundaries for %s', async (_label, inputs, expectedBody) => {
    await renderLoadedTargets();

    await fireEvent.changeText(screen.getByTestId('targets-calories-input'), inputs.calories);
    await fireEvent.changeText(screen.getByTestId('targets-protein-input'), inputs.protein);
    await fireEvent.changeText(screen.getByTestId('targets-carbs-input'), inputs.carbs);
    await fireEvent.changeText(screen.getByTestId('targets-fat-input'), inputs.fat);
    await fireEvent.press(screen.getByTestId('targets-save-button'));

    await waitFor(() => {
      expect(savedBodies).toEqual([expectedBody]);
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'calories below min (499)',
      'targets-calories-input',
      '499',
      'targets-calories-input-error',
      CALORIES_ERROR,
    ],
    [
      'calories above max (15001)',
      'targets-calories-input',
      '15001',
      'targets-calories-input-error',
      CALORIES_ERROR,
    ],
    [
      'calories decimal (2000.5)',
      'targets-calories-input',
      '2000.5',
      'targets-calories-input-error',
      CALORIES_ERROR,
    ],
    [
      'calories empty',
      'targets-calories-input',
      '',
      'targets-calories-input-error',
      CALORIES_ERROR,
    ],
    [
      'protein below min (-0.1)',
      'targets-protein-input',
      '-0.1',
      'targets-protein-input-error',
      PROTEIN_ERROR,
    ],
    [
      'protein above max (2000.1)',
      'targets-protein-input',
      '2000.1',
      'targets-protein-input-error',
      PROTEIN_ERROR,
    ],
    [
      'protein 2 decimal places (150.12)',
      'targets-protein-input',
      '150.12',
      'targets-protein-input-error',
      PROTEIN_ERROR,
    ],
    [
      'carbs below min (-0.1)',
      'targets-carbs-input',
      '-0.1',
      'targets-carbs-input-error',
      CARBS_ERROR,
    ],
    [
      'carbs above max (2000.1)',
      'targets-carbs-input',
      '2000.1',
      'targets-carbs-input-error',
      CARBS_ERROR,
    ],
    [
      'carbs 2 decimal places (220,25)',
      'targets-carbs-input',
      '220,25',
      'targets-carbs-input-error',
      CARBS_ERROR,
    ],
    [
      'fat below min (-0.1)',
      'targets-fat-input',
      '-0.1',
      'targets-fat-input-error',
      FAT_ERROR,
    ],
    [
      'fat above max (2000.1)',
      'targets-fat-input',
      '2000.1',
      'targets-fat-input-error',
      FAT_ERROR,
    ],
    [
      'fat 2 decimal places (65.99)',
      'targets-fat-input',
      '65.99',
      'targets-fat-input-error',
      FAT_ERROR,
    ],
  ] as const)(
    'rejects only %s while preserving input and clearing error on edit',
    async (_label, inputTestId, invalidValue, errorTestId, expectedMessage) => {
      await renderLoadedTargets();

      await fireEvent.changeText(screen.getByTestId(inputTestId), invalidValue);
      await fireEvent.press(screen.getByTestId('targets-save-button'));

      expect(screen.getByTestId(errorTestId)).toHaveTextContent(expectedMessage);
      expect(screen.getByTestId(inputTestId).props.value).toBe(invalidValue);
      expect(savedBodies).toEqual([]);

      const allErrorIds = [
        'targets-calories-input-error',
        'targets-protein-input-error',
        'targets-carbs-input-error',
        'targets-fat-input-error',
      ];
      for (const id of allErrorIds) {
        if (id !== errorTestId) {
          expect(screen.queryByTestId(id)).toBeNull();
        }
      }

      await fireEvent.changeText(screen.getByTestId(inputTestId), '600');
      expect(screen.queryByTestId(errorTestId)).toBeNull();
    },
  );

  it('maps server field errors, retries save error, and preserves input', async () => {
    let putAttempts = 0;
    mockFetch.mockImplementation(async (input: string | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.url;
      const method = (
        init?.method ?? (typeof input === 'string' ? 'GET' : input.method)
      ).toUpperCase();
      if (url.endsWith('/v1/nutrition/targets/suggestion') && method === 'GET') {
        const suggestionResponse: NutritionTargetsSuggestionResponse = {
          status: 'missing_data',
          missing_fields: ['weight_kg'],
          suggestion: null,
        };
        return makeJsonResponse(200, suggestionResponse);
      }
      if (url.endsWith('/v1/nutrition/targets') && method === 'GET') {
        return makeJsonResponse(200, { configured: true, targets: makeTargets() });
      }
      if (url.endsWith('/v1/nutrition/targets') && method === 'PUT') {
        putAttempts += 1;
        if (putAttempts === 1) {
          return makeJsonResponse(422, {
            error: {
              code: 'validation_error',
              message: 'Validation failed.',
              details: [
                { loc: ['body', 'calories_kcal'], msg: 'Calories rejected.' },
                { loc: ['body', 'protein_g'], msg: 'Protein rejected.' },
                { loc: ['body', 'carbs_g'], msg: 'Carbs rejected.' },
                { loc: ['body', 'fat_g'], msg: 'Fat rejected.' },
              ],
            },
          });
        }
        return makeJsonResponse(200, makeTargets({ calories_kcal: 2400 }));
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });

    await render(
      <TestProviders>
        <NutritionTargetsScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('targets-calories-input')).toBeOnTheScreen();
    });

    await fireEvent.changeText(screen.getByTestId('targets-calories-input'), '2400');
    await fireEvent.press(screen.getByTestId('targets-save-button'));

    await waitFor(() => {
      expect(screen.getByTestId('targets-save-error')).toBeOnTheScreen();
    });
    expect(screen.getByText('Validation failed.')).toBeOnTheScreen();
    expect(screen.getByTestId('targets-calories-input-error')).toHaveTextContent(
      'Calories rejected.',
    );
    expect(screen.getByTestId('targets-protein-input-error')).toHaveTextContent(
      'Protein rejected.',
    );
    expect(screen.getByTestId('targets-carbs-input-error')).toHaveTextContent('Carbs rejected.');
    expect(screen.getByTestId('targets-fat-input-error')).toHaveTextContent('Fat rejected.');
    expect(screen.getByTestId('targets-calories-input').props.value).toBe('2400');
    expect(mockBack).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('targets-save-error-retry'));
    await waitFor(() => {
      expect(mockBack).toHaveBeenCalledTimes(1);
    });
  });

  it('retries initial load error into unconfigured form and falls back cleanly on Back/Cancel', async () => {
    let getAttempts = 0;
    mockFetch.mockImplementation(async () => {
      getAttempts += 1;
      if (getAttempts === 1) {
        return makeJsonResponse(503, {
          error: { code: 'unavailable', message: 'Targets offline.', details: null },
        });
      }
      return makeJsonResponse(200, { configured: false, targets: null });
    });

    await render(
      <TestProviders>
        <NutritionTargetsScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('nutrition-targets-load-error')).toBeOnTheScreen();
    });
    expect(screen.getByText('Targets offline.')).toBeOnTheScreen();
    expect(screen.queryByTestId('targets-calories-input')).toBeNull();

    await fireEvent.press(screen.getByTestId('nutrition-targets-load-error-retry'));

    await waitFor(() => {
      expect(screen.getByTestId('targets-calories-input')).toBeOnTheScreen();
    });
    expect(screen.queryByTestId('nutrition-targets-load-error')).toBeNull();
    expect(screen.getByTestId('targets-calories-input').props.value).toBe('');

    await fireEvent.press(screen.getByTestId('targets-cancel-button'));
    expect(mockBack).toHaveBeenCalledTimes(1);

    mockCanGoBack.mockReturnValue(false);
    await fireEvent.press(screen.getByTestId('targets-back-button'));
    expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition?view=diary');

    await fireEvent.press(screen.getByTestId('targets-cancel-button'));
    expect(mockReplace).toHaveBeenCalledTimes(2);
  });

  it('stays silent on 401 load response', async () => {
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(401, {
        error: { code: 'unauthorized', message: 'Unauthorized', details: null },
      }),
    );

    await render(
      <TestProviders>
        <NutritionTargetsScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.queryByTestId('nutrition-targets-loading')).toBeNull();
    });
    expect(screen.queryByTestId('nutrition-targets-load-error')).toBeNull();
    expect(screen.queryByTestId('targets-calories-input')).toBeNull();
  });

  it('stays silent on 401 save response', async () => {
    mockFetch.mockImplementation(async (input: string | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.url;
      const method = (
        init?.method ?? (typeof input === 'string' ? 'GET' : input.method)
      ).toUpperCase();
      if (url.endsWith('/v1/nutrition/targets/suggestion') && method === 'GET') {
        const suggestionResponse: NutritionTargetsSuggestionResponse = {
          status: 'missing_data',
          missing_fields: ['weight_kg'],
          suggestion: null,
        };
        return makeJsonResponse(200, suggestionResponse);
      }
      if (url.endsWith('/v1/nutrition/targets') && method === 'GET') {
        return makeJsonResponse(200, { configured: true, targets: makeTargets() });
      }
      return makeJsonResponse(401, {
        error: { code: 'unauthorized', message: 'Unauthorized', details: null },
      });
    });

    await render(
      <TestProviders>
        <NutritionTargetsScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('targets-calories-input')).toBeOnTheScreen();
    });

    await fireEvent.press(screen.getByTestId('targets-save-button'));

    await waitFor(() => {
      expect(screen.getByTestId('targets-save-button')).not.toBeBusy();
    });
    expect(screen.queryByTestId('targets-save-error')).toBeNull();
    expect(screen.queryByTestId('targets-calories-input-error')).toBeNull();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('disables all controls and blocks duplicate submissions while saving', async () => {
    let putCount = 0;
    let finishSave!: (value: Response) => void;
    mockFetch.mockImplementation(async (input: string | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.url;
      const method = (
        init?.method ?? (typeof input === 'string' ? 'GET' : input.method)
      ).toUpperCase();
      if (url.endsWith('/v1/nutrition/targets/suggestion') && method === 'GET') {
        const suggestionResponse: NutritionTargetsSuggestionResponse = {
          status: 'missing_data',
          missing_fields: ['weight_kg'],
          suggestion: null,
        };
        return makeJsonResponse(200, suggestionResponse);
      }
      if (url.endsWith('/v1/nutrition/targets') && method === 'GET') {
        return makeJsonResponse(200, { configured: true, targets: makeTargets() });
      }
      if (url.endsWith('/v1/nutrition/targets') && method === 'PUT') {
        putCount += 1;
        return new Promise<Response>((resolve) => {
          finishSave = resolve;
        });
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });

    await render(
      <TestProviders>
        <NutritionTargetsScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('targets-calories-input')).toBeOnTheScreen();
    });

    await fireEvent.press(screen.getByTestId('targets-save-button'));
    await fireEvent.press(screen.getByTestId('targets-save-button'));

    expect(putCount).toBe(1);
    expect(screen.getByTestId('targets-save-button')).toBeBusy();
    expect(screen.getByTestId('targets-cancel-button')).toBeDisabled();
    expect(screen.getByTestId('targets-back-button')).toBeDisabled();
    expect(screen.getByTestId('targets-calories-input')).toBeDisabled();
    expect(screen.getByTestId('targets-protein-input')).toBeDisabled();
    expect(screen.getByTestId('targets-carbs-input')).toBeDisabled();
    expect(screen.getByTestId('targets-fat-input')).toBeDisabled();

    await fireEvent.press(screen.getByTestId('targets-cancel-button'));
    await fireEvent.press(screen.getByTestId('targets-back-button'));
    expect(mockBack).not.toHaveBeenCalled();

    await act(async () => {
      finishSave(makeJsonResponse(200, makeTargets()));
    });

    await waitFor(() => {
      expect(mockBack).toHaveBeenCalledTimes(1);
    });
  });

  it('Apply fills the four inputs without calling upsertNutritionTargets until user taps Save Targets', async () => {
    const suggestion = makeSuggestion({
      calories_kcal: 2350,
      protein_g: 176,
      carbs_g: 264,
      fat_g: 65,
    });
    mockFetch.mockImplementation(async (input: string | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.url;
      const method = (
        init?.method ?? (typeof input === 'string' ? 'GET' : input.method)
      ).toUpperCase();
      if (url.endsWith('/v1/nutrition/targets') && method === 'GET') {
        return makeJsonResponse(200, {
          configured: true,
          targets: makeTargets({ calories_kcal: 2000, protein_g: 150, carbs_g: 220, fat_g: 65 }),
        });
      }
      if (url.endsWith('/v1/nutrition/targets/suggestion') && method === 'GET') {
        return makeJsonResponse(200, {
          status: 'available',
          missing_fields: [],
          suggestion,
        } satisfies NutritionTargetsSuggestionResponse);
      }
      if (url.endsWith('/v1/nutrition/targets') && method === 'PUT') {
        const rawBody =
          typeof input === 'string'
            ? String(init?.body ?? '{}')
            : await input.clone().text();
        const parsed = JSON.parse(rawBody);
        savedBodies.push(parsed);
        return makeJsonResponse(200, makeTargets(parsed as Partial<NutritionTargetsResponse>));
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });

    await render(
      <TestProviders>
        <NutritionTargetsScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-apply-button')).toBeOnTheScreen();
    });

    await fireEvent.press(screen.getByTestId('suggested-targets-apply-button'));

    expect(screen.getByTestId('targets-calories-input').props.value).toBe('2350');
    expect(screen.getByTestId('targets-protein-input').props.value).toBe('176');
    expect(screen.getByTestId('targets-carbs-input').props.value).toBe('264');
    expect(screen.getByTestId('targets-fat-input').props.value).toBe('65');
    expect(savedBodies).toEqual([]);
    expect(mockBack).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('targets-save-button'));

    await waitFor(() => {
      expect(savedBodies).toEqual([
        { calories_kcal: 2350, protein_g: 176, carbs_g: 264, fat_g: 65 },
      ]);
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('allows typing and saving targets by hand when getNutritionTargetsSuggestion fails', async () => {
    mockFetch.mockImplementation(async (input: string | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.url;
      const method = (
        init?.method ?? (typeof input === 'string' ? 'GET' : input.method)
      ).toUpperCase();
      if (url.endsWith('/v1/nutrition/targets') && method === 'GET') {
        return makeJsonResponse(200, { configured: false, targets: null });
      }
      if (url.endsWith('/v1/nutrition/targets/suggestion') && method === 'GET') {
        return makeJsonResponse(503, {
          error: { code: 'unavailable', message: 'Suggestion unavailable.', details: null },
        });
      }
      if (url.endsWith('/v1/nutrition/targets') && method === 'PUT') {
        const rawBody =
          typeof input === 'string'
            ? String(init?.body ?? '{}')
            : await input.clone().text();
        const parsed = JSON.parse(rawBody);
        savedBodies.push(parsed);
        return makeJsonResponse(200, makeTargets(parsed as Partial<NutritionTargetsResponse>));
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });

    await render(
      <TestProviders>
        <NutritionTargetsScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-load-error')).toBeOnTheScreen();
    });
    expect(screen.getByText('Suggestion unavailable.')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByTestId('targets-calories-input'), '2150');
    await fireEvent.changeText(screen.getByTestId('targets-protein-input'), '165');
    await fireEvent.changeText(screen.getByTestId('targets-carbs-input'), '230');
    await fireEvent.changeText(screen.getByTestId('targets-fat-input'), '63');
    await fireEvent.press(screen.getByTestId('targets-save-button'));

    await waitFor(() => {
      expect(savedBodies).toEqual([
        { calories_kcal: 2150, protein_g: 165, carbs_g: 230, fat_g: 63 },
      ]);
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
