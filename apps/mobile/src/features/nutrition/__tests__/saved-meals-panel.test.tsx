import type {
  CustomFoodListResponse,
  NutritionDiaryDayResponse,
  SavedMealSummaryResponse,
} from '@elumia/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import NutritionScreen from '@/app/(app)/nutrition/index';
import { useDiaryChanges } from '@/features/nutrition/diary-changes';
import { SavedMealsView } from '@/features/nutrition/SavedMealsView';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { ToastProvider } from '@/ui/primitives/Toast';

const INITIAL_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

interface CapturedRequest {
  url: string;
  method: string;
  body: unknown;
}

function makeJsonResponse(status: number, body: unknown): Response {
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

function makeSavedMeal(
  overrides: Partial<SavedMealSummaryResponse> = {},
): SavedMealSummaryResponse {
  return {
    id: 'meal-1',
    name: 'Morning Oats Bowl',
    item_count: 3,
    totals: {
      calories_kcal: 540,
      protein_g: 36.5,
      carbs_g: 68.2,
      fat_g: 13.4,
    },
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
  };
}

function makeDiaryDay(date = '2026-12-20'): NutritionDiaryDayResponse {
  return {
    date,
    today_date: '2026-12-20',
    timezone: 'UTC',
    targets_configured: false,
    targets: null,
    consumed: {
      calories_kcal: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    },
    slots: [
      {
        meal_slot: 'breakfast',
        entries: [],
        subtotal: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
      },
      {
        meal_slot: 'lunch',
        entries: [],
        subtotal: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
      },
      {
        meal_slot: 'dinner',
        entries: [],
        subtotal: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
      },
      {
        meal_slot: 'snacks',
        entries: [],
        subtotal: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
      },
    ],
  };
}

function makeCustomFoodList(): CustomFoodListResponse {
  return {
    items: [],
    total: 0,
    limit: 100,
    offset: 0,
    has_more: false,
  };
}

async function readCapturedRequest(
  input: string | Request,
  init?: RequestInit,
): Promise<CapturedRequest> {
  if (typeof input === 'string') {
    const rawBody = typeof init?.body === 'string' ? init.body : undefined;
    return {
      url: input,
      method: (init?.method ?? 'GET').toUpperCase(),
      body: rawBody ? JSON.parse(rawBody) : undefined,
    };
  }

  let body: unknown;
  try {
    const text = await input.clone().text();
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }

  return {
    url: input.url,
    method: input.method.toUpperCase(),
    body,
  };
}

function TestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>
        <ToastProvider>{children}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('SavedMealsView & Nutrition index tab wiring', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let captured: CapturedRequest[];
  let mockPush: jest.Mock;
  let mockBack: jest.Mock;
  let mockDismiss: jest.Mock;
  let mockDismissTo: jest.Mock;
  let mockSetParams: jest.Mock;

  beforeEach(async () => {
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    captured = [];
    mockFetch = jest.fn();
    globalThis.fetch = (async (input: string | Request, init?: RequestInit) => {
      captured.push(await readCapturedRequest(input, init));
      return mockFetch(input, init);
    }) as unknown as typeof fetch;

    mockPush = jest.fn();
    mockBack = jest.fn();
    mockDismiss = jest.fn();
    mockDismissTo = jest.fn();
    mockSetParams = jest.fn();
    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => undefined,
      getParent: () => undefined,
    });
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: jest.fn(),
      navigate: jest.fn(),
      back: mockBack,
      dismiss: mockDismiss,
      dismissTo: mockDismissTo,
      setParams: mockSetParams,
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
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

  it('renders saved meals list with item count, tabular macros, and navigation CTAs', async () => {
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(200, [
        makeSavedMeal(),
        makeSavedMeal({
          id: 'meal-2',
          name: 'Espresso Shake',
          item_count: 1,
          totals: {
            calories_kcal: 185,
            protein_g: 24,
            carbs_g: 8,
            fat_g: 4.5,
          },
        }),
      ]),
    );

    await render(
      <TestProviders>
        <SavedMealsView activeDate="2026-12-18" />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-name-meal-1').props.children).toBe('Morning Oats Bowl');
    });

    expect(screen.getByTestId('saved-meal-count-meal-1').props.children).toBe('3 items');
    expect(screen.getByTestId('saved-meal-macros-meal-1').props.children).toBe(
      '540 kcal · P 36.5g · C 68.2g · F 13.4g',
    );
    expect(screen.getByTestId('saved-meal-count-meal-2').props.children).toBe('1 item');
    expect(screen.getByTestId('saved-meal-macros-meal-2').props.children).toBe(
      '185 kcal · P 24g · C 8g · F 4.5g',
    );

    await fireEvent.press(screen.getByTestId('saved-meals-new-button'));
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/nutrition/saved-meals/new');

    await fireEvent.press(screen.getByTestId('saved-meal-open-meal-1'));
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/nutrition/saved-meals/meal-1');

    await fireEvent.press(screen.getByTestId('saved-meal-edit-meal-2'));
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/nutrition/saved-meals/meal-2');
  });

  it('renders empty state and retryable load error banner', async () => {
    mockFetch
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce(makeJsonResponse(200, []));

    await render(
      <TestProviders>
        <SavedMealsView />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meals-load-error')).toHaveTextContent(/Network offline/);
    });

    await fireEvent.press(screen.getByTestId('saved-meals-load-error-retry'));

    await waitFor(() => {
      expect(screen.getByTestId('saved-meals-empty')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('saved-meals-empty-new-button'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/nutrition/saved-meals/new');
  });

  it('defaults Apply modal date to active diary date and submits selected (entry_date, meal_slot)', async () => {
    const onApplied = jest.fn();
    mockFetch
      .mockResolvedValueOnce(makeJsonResponse(200, [makeSavedMeal()]))
      .mockResolvedValueOnce(makeJsonResponse(201, makeDiaryDay('2026-12-19')));

    await render(
      <TestProviders>
        <SavedMealsView activeDate="2026-12-18" onApplied={onApplied} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-apply-meal-1')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('saved-meal-apply-meal-1'));

    expect(screen.getByTestId('apply-saved-meal-modal')).toBeTruthy();
    expect(screen.getByTestId('apply-meal-date-input').props.value).toBe('2026-12-18');
    expect(screen.getByTestId('apply-meal-slot-breakfast').props.accessibilityState).toMatchObject({
      checked: true,
    });

    await fireEvent.press(screen.getByTestId('apply-meal-next-date-button'));
    expect(screen.getByTestId('apply-meal-date-input').props.value).toBe('2026-12-19');

    await fireEvent.press(screen.getByTestId('apply-meal-slot-lunch'));
    expect(screen.getByTestId('apply-meal-slot-lunch').props.accessibilityState).toMatchObject({
      checked: true,
    });

    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));

    await waitFor(() => {
      expect(captured).toHaveLength(2);
    });
    expect(captured[1].url).toMatch(/\/v1\/nutrition\/saved-meals\/meal-1\/apply$/);
    expect(captured[1].method).toBe('POST');
    expect(captured[1].body).toEqual({
      entry_date: '2026-12-19',
      meal_slot: 'lunch',
    });
    expect(onApplied).toHaveBeenCalledWith('2026-12-19');
    expect(screen.queryByTestId('apply-saved-meal-modal')).toBeNull();
  });

  it('validates invalid date input and shows retryable error banners on 409 cap and network errors', async () => {
    const onApplied = jest.fn();
    mockFetch
      .mockResolvedValueOnce(makeJsonResponse(200, [makeSavedMeal()]))
      .mockResolvedValueOnce(
        makeJsonResponse(409, {
          error: {
            code: 'conflict',
            message: 'Maximum of 100 diary entries per day reached.',
            details: null,
          },
        }),
      )
      .mockRejectedValueOnce(new Error('Temporary timeout'))
      .mockResolvedValueOnce(makeJsonResponse(201, makeDiaryDay('2026-12-17')));

    await render(
      <TestProviders>
        <SavedMealsView activeDate="2026-12-18" onApplied={onApplied} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-apply-meal-1')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('saved-meal-apply-meal-1'));

    await fireEvent.changeText(screen.getByTestId('apply-meal-date-input'), '2026-02-29');
    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));
    expect(screen.getByTestId('apply-meal-date-input-error').props.children).toBe(
      'Enter a valid date in YYYY-MM-DD format.',
    );
    expect(captured).toHaveLength(1);

    await fireEvent.changeText(screen.getByTestId('apply-meal-date-input'), '2026-12-18');
    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));

    await waitFor(() => {
      expect(screen.getByTestId('apply-meal-error')).toHaveTextContent(
        /Maximum of 100 diary entries per day reached\./,
      );
    });
    expect(screen.getByTestId('apply-saved-meal-modal')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('apply-meal-prev-date-button'));
    expect(screen.getByTestId('apply-meal-date-input').props.value).toBe('2026-12-17');

    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));
    await waitFor(() => {
      expect(screen.getByTestId('apply-meal-error')).toHaveTextContent(/Temporary timeout/);
    });

    await fireEvent.press(screen.getByTestId('apply-meal-error-retry'));
    await waitFor(() => {
      expect(onApplied).toHaveBeenCalledWith('2026-12-17');
    });
  });

  it('wires Diary | Meals | Foods segments and Apply Meal slot picker mode in NutritionScreen', async () => {
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/diary')) {
        return makeJsonResponse(200, makeDiaryDay('2026-12-16'));
      }
      if (url.includes('/v1/nutrition/saved-meals/meal-1/apply')) {
        return makeJsonResponse(201, makeDiaryDay('2026-12-16'));
      }
      if (url.includes('/v1/nutrition/saved-meals')) {
        return makeJsonResponse(200, [makeSavedMeal()]);
      }
      if (url.includes('/v1/nutrition/custom-foods') || url.includes('/v1/nutrition/library')) {
        return makeJsonResponse(200, makeCustomFoodList());
      }
      return makeJsonResponse(404, {});
    });

    (useLocalSearchParams as jest.Mock).mockReturnValue({
      view: 'meals',
      date: '2026-12-16',
      apply_date: '2026-12-16',
      apply_slot: 'dinner',
    });

    const mealsView = await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );

    expect(screen.getByTestId('nutrition-view-meals').props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.getByTestId('nutrition-panel-meals')).toBeTruthy();
    expect(screen.getByTestId('saved-meals-apply-target-text').props.children).toBe(
      'Target slot: Dinner · 2026-12-16',
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-apply-meal-1')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('saved-meal-apply-meal-1'));
    expect(screen.getByTestId('apply-meal-date-input').props.value).toBe('2026-12-16');
    expect(screen.getByTestId('apply-meal-slot-dinner').props.accessibilityState).toMatchObject({
      checked: true,
    });

    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));
    await waitFor(() => {
      expect(mockSetParams).toHaveBeenCalledWith({
        view: 'diary',
        date: '2026-12-16',
        apply_date: undefined,
        apply_slot: undefined,
      });
    });

    await fireEvent.press(screen.getByTestId('saved-meals-clear-target-button'));
    expect(mockSetParams).toHaveBeenCalledWith({
      apply_date: undefined,
      apply_slot: undefined,
    });

    await fireEvent.press(screen.getByTestId('nutrition-view-foods'));
    expect(mockSetParams).toHaveBeenCalledWith({
      view: 'foods',
      apply_date: undefined,
      apply_slot: undefined,
    });
    await mealsView.unmount();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'foods' });
    const foodsView = await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );

    expect(screen.getByTestId('nutrition-panel-foods')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('custom-foods-empty')).toBeTruthy();
    });
    await foodsView.unmount();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'diary', date: '2026-12-16' });
    await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );

    expect(screen.getByTestId('nutrition-panel-diary')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('16 Dec');
    });
  });

  it('reloads the hidden diary after applying a meal and again after Undo', async () => {
    let diaryReads = 0;
    const applied = makeDiaryDay('2026-12-16');
    applied.slots[0].entries = ['a', 'b', 'c'].map((id) => ({
      id,
    })) as unknown as NutritionDiaryDayResponse['slots'][number]['entries'];
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/diary/entries/')) {
        return makeJsonResponse(204, undefined);
      }
      if (url.includes('/v1/nutrition/diary')) {
        diaryReads += 1;
        return makeJsonResponse(200, makeDiaryDay('2026-12-16'));
      }
      if (url.endsWith('/apply')) {
        return makeJsonResponse(201, applied);
      }
      return makeJsonResponse(200, [makeSavedMeal()]);
    });
    // The date does not change on apply, so only the reload key can refresh the diary.
    (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'meals', date: '2026-12-16' });

    await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-apply-meal-1')).toBeTruthy();
    });
    const readsBeforeApply = diaryReads;

    await fireEvent.press(screen.getByTestId('saved-meal-apply-meal-1'));
    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));
    await waitFor(() => {
      expect(diaryReads).toBe(readsBeforeApply + 1);
    });

    await fireEvent.press(screen.getByText('Undo'));
    await waitFor(() => {
      expect(diaryReads).toBe(readsBeforeApply + 2);
    });
    expect(captured.filter((request) => request.method === 'DELETE')).toHaveLength(3);
  });

  it.each([
    ['2028-02-29', true],
    ['2027-02-29', false],
    ['2026-12-31', true],
    ['2026-12-32', false],
  ])('shows the apply target for apply_date=%s: %s', async (applyDate, accepted) => {
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      return makeJsonResponse(200, url.includes('/v1/nutrition/diary') ? makeDiaryDay() : []);
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'meals', apply_date: applyDate });

    await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );

    expect(screen.queryByTestId('saved-meals-apply-target-banner') !== null).toBe(accepted);
  });

  it('ignores 401 responses on load and apply without displaying error banners', async () => {
    mockFetch
      .mockResolvedValueOnce(
        makeJsonResponse(401, { error: { code: 'unauthorized', message: 'Expired', details: null } }),
      )
      .mockResolvedValueOnce(makeJsonResponse(200, [makeSavedMeal()]))
      .mockResolvedValueOnce(
        makeJsonResponse(401, { error: { code: 'unauthorized', message: 'Expired', details: null } }),
      );

    const firstRender = await render(
      <TestProviders>
        <SavedMealsView />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(captured).toHaveLength(1);
    });
    expect(screen.queryByTestId('saved-meals-load-error')).toBeNull();
    await firstRender.unmount();

    await render(
      <TestProviders>
        <SavedMealsView activeDate="2026-12-20" />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-apply-meal-1')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('saved-meal-apply-meal-1'));
    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));

    await waitFor(() => {
      expect(captured).toHaveLength(3);
    });
    expect(screen.queryByTestId('apply-meal-error')).toBeNull();
  });

  it('returns to the meal page via router.back and reloads subscribers when Apply meal was opened from MealView', async () => {
    const onMealChanged = jest.fn();
    function MealSubscriber() {
      useDiaryChanges(onMealChanged);
      return null;
    }

    const applied = makeDiaryDay('2026-12-16');
    applied.slots[2].entries = ['e1', 'e2'].map((id) => ({
      id,
    })) as unknown as NutritionDiaryDayResponse['slots'][number]['entries'];

    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/diary/entries/')) {
        return makeJsonResponse(204, undefined);
      }
      if (url.includes('/v1/nutrition/diary')) {
        return makeJsonResponse(200, makeDiaryDay('2026-12-16'));
      }
      if (url.endsWith('/apply')) {
        return makeJsonResponse(201, applied);
      }
      return makeJsonResponse(200, [makeSavedMeal({ item_count: 2 })]);
    });

    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => ({
        index: 2,
        routes: [
          { name: 'index' },
          { name: 'meal', params: { date: '2026-12-16', slot: 'dinner', from: 'home' } },
          {
            name: 'index',
            params: { view: 'meals', apply_date: '2026-12-16', apply_slot: 'dinner' },
          },
        ],
      }),
      getParent: () => undefined,
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      view: 'meals',
      apply_date: '2026-12-16',
      apply_slot: 'dinner',
    });

    await render(
      <TestProviders>
        <MealSubscriber />
        <NutritionScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-apply-meal-1')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('saved-meal-apply-meal-1'));
    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));

    await waitFor(() => {
      expect(mockBack).toHaveBeenCalledTimes(1);
    });
    expect(mockSetParams).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    expect(onMealChanged).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText('Undo'));
    await waitFor(() => {
      expect(onMealChanged).toHaveBeenCalledTimes(2);
    });
  });

  it('dismisses back to diary without duplicating index if target was cleared after opening from MealView', async () => {
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/diary')) {
        return makeJsonResponse(200, makeDiaryDay('2026-12-16'));
      }
      if (url.endsWith('/apply')) {
        return makeJsonResponse(201, makeDiaryDay('2026-12-16'));
      }
      return makeJsonResponse(200, [makeSavedMeal()]);
    });

    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => ({
        index: 2,
        routes: [
          { name: 'index' },
          { name: 'meal', params: { date: '2026-12-16', slot: 'dinner' } },
          { name: 'index', params: { view: 'meals' } },
        ],
      }),
      getParent: () => undefined,
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      view: 'meals',
      date: '2026-12-16',
    });

    await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-apply-meal-1')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('saved-meal-apply-meal-1'));
    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));

    await waitFor(() => {
      expect(mockDismissTo).toHaveBeenCalledWith('/(app)/nutrition?view=diary&date=2026-12-16');
    });
    expect(mockDismiss).toHaveBeenCalledWith(1);
    expect(mockDismiss.mock.invocationCallOrder[0]).toBeLessThan(
      mockDismissTo.mock.invocationCallOrder[0],
    );
    expect(mockSetParams).not.toHaveBeenCalled();
  });
});
