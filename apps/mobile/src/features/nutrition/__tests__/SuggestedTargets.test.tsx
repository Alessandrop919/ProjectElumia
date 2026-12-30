import type {
  NutritionTargetsSuggestionResponse,
  SuggestedNutritionTargets,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SuggestedTargets } from '@/features/nutrition/SuggestedTargets';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const INITIAL_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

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
    calories_kcal: 2240,
    protein_g: 168,
    carbs_g: 252,
    fat_g: 62,
    bmr_kcal: 1768,
    tdee_kcal: 2740,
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

function TestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>{children}</ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('SuggestedTargets', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockPush: jest.Mock;

  beforeEach(async () => {
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    mockPush = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: jest.fn(),
      navigate: jest.fn(),
      back: jest.fn(),
      dismissAll: jest.fn(),
      canGoBack: jest.fn(() => true),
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

  it('shows loading skeleton while suggestion request is pending', async () => {
    let resolveSuggestion!: (value: Response) => void;
    mockFetch.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveSuggestion = resolve;
        }),
    );

    const onApply = jest.fn();
    await render(
      <TestProviders>
        <SuggestedTargets onApply={onApply} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(resolveSuggestion).toBeDefined();
    });
    expect(screen.getByTestId('suggested-targets-loading')).toBeOnTheScreen();

    const body: NutritionTargetsSuggestionResponse = {
      status: 'available',
      missing_fields: [],
      suggestion: makeSuggestion(),
    };
    await act(async () => {
      resolveSuggestion(makeJsonResponse(200, body));
    });

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-available')).toBeOnTheScreen();
    });
    expect(screen.queryByTestId('suggested-targets-loading')).toBeNull();
  });

  it('renders available suggestion without sex-averaged or floor notices and calls onApply', async () => {
    const suggestion = makeSuggestion({
      calories_kcal: 2240,
      protein_g: 168,
      carbs_g: 252,
      fat_g: 62,
      sex_averaged: false,
      calorie_floor_applied: false,
    });
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(200, {
        status: 'available',
        missing_fields: [],
        suggestion,
      } satisfies NutritionTargetsSuggestionResponse),
    );

    const onApply = jest.fn();
    await render(
      <TestProviders>
        <SuggestedTargets onApply={onApply} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-available')).toBeOnTheScreen();
    });

    expect(screen.getByTestId('suggested-targets-calories')).toHaveTextContent(/2,240 kcal/);
    expect(screen.getByTestId('suggested-targets-protein')).toHaveTextContent(/168g/);
    expect(screen.getByTestId('suggested-targets-carbs')).toHaveTextContent(/252g/);
    expect(screen.getByTestId('suggested-targets-fat')).toHaveTextContent(/62g/);

    expect(
      screen.getByText(/BMR \(Mifflin-St Jeor\): 1,768 kcal × 1\.55 \(Moderately active\) = 2,740 kcal TDEE\./),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/Goal adjustment \(Lose weight\): -500 kcal\. Macro split: 30% protein \/ 45% carbs \/ 25% fat\./),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/estimate and are not medical advice.*healthcare professional or dietitian/i),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/Pressing Apply fills the target inputs below without saving until you tap Save Targets\./),
    ).toBeOnTheScreen();

    expect(screen.queryByTestId('suggested-targets-sex-averaged')).toBeNull();
    expect(screen.queryByTestId('suggested-targets-calorie-floor')).toBeNull();

    await fireEvent.press(screen.getByTestId('suggested-targets-apply-button'));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(suggestion);
  });

  it('renders sex-averaged and calorie-floor disclosures when both are true', async () => {
    const suggestion = makeSuggestion({
      calories_kcal: 1350,
      protein_g: 101,
      carbs_g: 152,
      fat_g: 38,
      bmr_kcal: 1200,
      tdee_kcal: 1440,
      activity_level: 'sedentary',
      activity_multiplier: 1.2,
      goal: 'lose',
      goal_delta_kcal: -500,
      sex_averaged: true,
      calorie_floor_applied: true,
      calorie_floor_kcal: 1350,
    });
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(200, {
        status: 'available',
        missing_fields: [],
        suggestion,
      } satisfies NutritionTargetsSuggestionResponse),
    );

    await render(
      <TestProviders>
        <SuggestedTargets onApply={jest.fn()} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-available')).toBeOnTheScreen();
    });

    expect(screen.getByTestId('suggested-targets-sex-averaged')).toHaveTextContent(
      /sex was not provided \(Prefer not to say or empty\).*mean of the male and female formulas/i,
    );
    expect(screen.getByTestId('suggested-targets-calorie-floor')).toHaveTextContent(
      /minimum daily floor of 1,350 kcal/i,
    );
  });

  it('lists partial missing fields by readable name and navigates to /(app)/profile/body', async () => {
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(200, {
        status: 'missing_data',
        missing_fields: ['weight_kg', 'goal'],
        suggestion: null,
      } satisfies NutritionTargetsSuggestionResponse),
    );

    await render(
      <TestProviders>
        <SuggestedTargets onApply={jest.fn()} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-missing-data')).toBeOnTheScreen();
    });

    expect(screen.getByTestId('suggested-targets-missing-weight_kg')).toHaveTextContent(/Weight/);
    expect(screen.getByTestId('suggested-targets-missing-goal')).toHaveTextContent(/Goal/);
    expect(screen.queryByTestId('suggested-targets-missing-height_cm')).toBeNull();
    expect(screen.queryByTestId('suggested-targets-missing-birth_year')).toBeNull();
    expect(screen.queryByTestId('suggested-targets-missing-activity_level')).toBeNull();
    expect(screen.queryByTestId('suggested-targets-apply-button')).toBeNull();

    await fireEvent.press(screen.getByTestId('suggested-targets-body-data-button'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/profile/body');
  });

  it('lists all five missing fields when all required body data is missing', async () => {
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(200, {
        status: 'missing_data',
        missing_fields: ['weight_kg', 'height_cm', 'birth_year', 'activity_level', 'goal'],
        suggestion: null,
      } satisfies NutritionTargetsSuggestionResponse),
    );

    await render(
      <TestProviders>
        <SuggestedTargets onApply={jest.fn()} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-missing-data')).toBeOnTheScreen();
    });

    expect(screen.getByTestId('suggested-targets-missing-weight_kg')).toHaveTextContent(/Weight/);
    expect(screen.getByTestId('suggested-targets-missing-height_cm')).toHaveTextContent(/Height/);
    expect(screen.getByTestId('suggested-targets-missing-birth_year')).toHaveTextContent(
      /Birth year/,
    );
    expect(screen.getByTestId('suggested-targets-missing-activity_level')).toHaveTextContent(
      /Activity level/,
    );
    expect(screen.getByTestId('suggested-targets-missing-goal')).toHaveTextContent(/Goal/);
  });

  it('renders under_18 notice with no calorie or macro numbers and no Apply button', async () => {
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(200, {
        status: 'under_18',
        missing_fields: [],
        suggestion: null,
      } satisfies NutritionTargetsSuggestionResponse),
    );

    await render(
      <TestProviders>
        <SuggestedTargets onApply={jest.fn()} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-under-18')).toBeOnTheScreen();
    });

    expect(
      screen.getByText(/not available for users under 18.*not medical advice/i),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('suggested-targets-apply-button')).toBeNull();
    expect(screen.queryByTestId('suggested-targets-calories')).toBeNull();
    expect(screen.queryByTestId('suggested-targets-protein')).toBeNull();
    expect(screen.queryByTestId('suggested-targets-carbs')).toBeNull();
    expect(screen.queryByTestId('suggested-targets-fat')).toBeNull();
    expect(screen.queryByText(/kcal/i)).toBeNull();
  });

  it('shows non-blocking error with retry and recovers on retry', async () => {
    let attempts = 0;
    mockFetch.mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) {
        return makeJsonResponse(503, {
          error: { code: 'unavailable', message: 'Suggestion service offline.', details: null },
        });
      }
      return makeJsonResponse(200, {
        status: 'available',
        missing_fields: [],
        suggestion: makeSuggestion({ calories_kcal: 2500, goal: 'maintain', goal_delta_kcal: 0 }),
      } satisfies NutritionTargetsSuggestionResponse);
    });

    await render(
      <TestProviders>
        <SuggestedTargets onApply={jest.fn()} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-load-error')).toBeOnTheScreen();
    });
    expect(screen.getByText('Suggestion service offline.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('suggested-targets-load-error-retry'));

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-available')).toBeOnTheScreen();
    });
    expect(screen.queryByTestId('suggested-targets-load-error')).toBeNull();
    expect(screen.getByTestId('suggested-targets-calories')).toHaveTextContent(/2,500 kcal/);
    expect(
      screen.getByText(/Goal adjustment \(Maintain\): 0 kcal\./),
    ).toBeOnTheScreen();
  });

  it('stays silent on 401 response', async () => {
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(401, {
        error: { code: 'unauthorized', message: 'Unauthorized', details: null },
      }),
    );

    await render(
      <TestProviders>
        <SuggestedTargets onApply={jest.fn()} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.queryByTestId('suggested-targets-loading')).toBeNull();
    });
    expect(screen.queryByTestId('suggested-targets-card')).toBeNull();
    expect(screen.queryByTestId('suggested-targets-load-error')).toBeNull();
  });

  it('reloads suggestion when screen regains focus', async () => {
    let focusCallback: (() => void) | undefined;
    (useFocusEffect as jest.Mock).mockImplementation((cb: () => void) => {
      focusCallback = cb;
      useEffect(cb, [cb]);
    });

    mockFetch
      .mockResolvedValueOnce(
        makeJsonResponse(200, {
          status: 'missing_data',
          missing_fields: ['weight_kg'],
          suggestion: null,
        } satisfies NutritionTargetsSuggestionResponse),
      )
      .mockResolvedValueOnce(
        makeJsonResponse(200, {
          status: 'available',
          missing_fields: [],
          suggestion: makeSuggestion({
            calories_kcal: 2900,
            goal: 'gain',
            goal_delta_kcal: 300,
            protein_pct: 25,
            carbs_pct: 50,
            fat_pct: 25,
          }),
        } satisfies NutritionTargetsSuggestionResponse),
      );

    await render(
      <TestProviders>
        <SuggestedTargets onApply={jest.fn()} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-missing-data')).toBeOnTheScreen();
    });

    await act(async () => {
      focusCallback?.();
    });

    await waitFor(() => {
      expect(screen.getByTestId('suggested-targets-available')).toBeOnTheScreen();
    });
    expect(screen.getByTestId('suggested-targets-calories')).toHaveTextContent(/2,900 kcal/);
    expect(
      screen.getByText(/Goal adjustment \(Gain weight\): \+300 kcal\./),
    ).toBeOnTheScreen();
  });
});
