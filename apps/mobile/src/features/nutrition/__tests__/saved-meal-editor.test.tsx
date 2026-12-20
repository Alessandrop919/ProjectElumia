import type {
  CustomFoodListResponse,
  CustomFoodResponse,
  FoodSearchResponse,
  NutritionDiaryDayResponse,
  NutritionDiaryEntryResponse,
  SavedMealDetailResponse,
  SavedMealItemResponse,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance, BackHandler } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import SavedMealDetailScreen from '@/app/(app)/nutrition/saved-meals/[id]';
import NewSavedMealScreen from '@/app/(app)/nutrition/saved-meals/new';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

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

function makeCustomFood(overrides: Partial<CustomFoodResponse> = {}): CustomFoodResponse {
  return {
    id: 'cf-1',
    name: 'Whey Isolate',
    brand: 'Elumia Nutrition',
    barcode: '4006381333931',
    calories_kcal_100g: 370,
    protein_g_100g: 85,
    carbs_g_100g: 3,
    fat_g_100g: 1.5,
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
  };
}

function makeCustomFoodList(items: CustomFoodResponse[] = []): CustomFoodListResponse {
  return {
    items,
    total: items.length,
    limit: 100,
    offset: 0,
    has_more: false,
  };
}

function makeDiaryEntry(
  overrides: Partial<NutritionDiaryEntryResponse> = {},
): NutritionDiaryEntryResponse {
  return {
    id: 'entry-1',
    entry_date: '2026-12-20',
    meal_slot: 'breakfast',
    source_type: 'custom',
    custom_food_id: 'cf-1',
    off_code: null,
    food_name: 'Rolled Oats',
    brand: 'Elumia Pantry',
    barcode: null,
    calories_kcal_100g: 380,
    protein_g_100g: 13,
    carbs_g_100g: 66,
    fat_g_100g: 7,
    quantity_g: 80,
    consumed: {
      calories_kcal: 304,
      protein_g: 10.4,
      carbs_g: 52.8,
      fat_g: 5.6,
    },
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
  };
}

function makeDiaryDay(
  breakfastEntries: NutritionDiaryEntryResponse[],
  date = '2026-12-20',
): NutritionDiaryDayResponse {
  return {
    date,
    today_date: '2026-12-20',
    timezone: 'UTC',
    targets_configured: false,
    targets: null,
    consumed: {
      calories_kcal: 304,
      protein_g: 10.4,
      carbs_g: 52.8,
      fat_g: 5.6,
    },
    slots: [
      {
        meal_slot: 'breakfast',
        entries: breakfastEntries,
        subtotal: { calories_kcal: 304, protein_g: 10.4, carbs_g: 52.8, fat_g: 5.6 },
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

function makeSavedMealItem(overrides: Partial<SavedMealItemResponse> = {}): SavedMealItemResponse {
  return {
    id: 'smi-1',
    item_order: 0,
    source_type: 'custom',
    custom_food_id: 'cf-historical',
    off_code: null,
    food_name: 'Historical Oats',
    brand: 'Old Brand',
    barcode: '12345678',
    calories_kcal_100g: 360,
    protein_g_100g: 12,
    carbs_g_100g: 62,
    fat_g_100g: 6.5,
    quantity_g: 100,
    totals: {
      calories_kcal: 360,
      protein_g: 12,
      carbs_g: 62,
      fat_g: 6.5,
    },
    ...overrides,
  };
}

function makeSavedMealDetail(
  overrides: Partial<SavedMealDetailResponse> = {},
): SavedMealDetailResponse {
  return {
    id: 'meal-1',
    name: 'Morning Oats Bowl',
    item_count: 1,
    items: [makeSavedMealItem()],
    totals: {
      calories_kcal: 360,
      protein_g: 12,
      carbs_g: 62,
      fat_g: 6.5,
    },
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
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
      <ThemeProvider>{children}</ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('SavedMealEditor & saved-meals screens', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let captured: CapturedRequest[];
  let mockPush: jest.Mock;
  let mockReplace: jest.Mock;
  let mockBack: jest.Mock;
  let mockCanGoBack: jest.Mock;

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
    mockReplace = jest.fn();
    mockBack = jest.fn();
    mockCanGoBack = jest.fn(() => true);

    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: mockReplace,
      navigate: jest.fn(),
      back: mockBack,
      canGoBack: mockCanGoBack,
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

  it('captures <= 30-item slot via createSavedMealFromSlot when items are unchanged', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      from_date: '2026-12-20',
      from_slot: 'breakfast',
    });

    mockFetch
      .mockResolvedValueOnce(
        makeJsonResponse(
          200,
          makeDiaryDay([
            makeDiaryEntry({ id: 'entry-1', food_name: 'Rolled Oats', quantity_g: 80 }),
            makeDiaryEntry({
              id: 'entry-2',
              source_type: 'open_food_facts',
              custom_food_id: null,
              off_code: 'off-milk-1',
              food_name: 'Whole Milk',
              calories_kcal_100g: 62,
              protein_g_100g: 3.3,
              carbs_g_100g: 4.8,
              fat_g_100g: 3.5,
              quantity_g: 200,
            }),
          ]),
        ),
      )
      .mockResolvedValueOnce(makeJsonResponse(201, makeSavedMealDetail({ name: 'Weekday Oats' })));

    await render(
      <TestProviders>
        <NewSavedMealScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-capture-banner')).toBeTruthy();
    });

    expect(screen.getByTestId('saved-meal-item-0-name').props.children).toBe('Rolled Oats');
    expect(screen.getByTestId('saved-meal-item-1-name').props.children).toBe('Whole Milk');
    expect(screen.queryByTestId('saved-meal-item-cap-notice')).toBeNull();
    // 304 + 124 = 428 kcal
    expect(screen.getByTestId('saved-meal-rollup-kcal').props.children).toBe('428');

    await fireEvent.changeText(screen.getByTestId('saved-meal-name-input'), 'Weekday Oats');
    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));

    await waitFor(() => {
      expect(captured).toHaveLength(2);
    });

    expect(captured[1].url).toMatch(/\/v1\/nutrition\/saved-meals\/from-slot$/);
    expect(captured[1].method).toBe('POST');
    expect(captured[1].body).toEqual({
      name: 'Weekday Oats',
      entry_date: '2026-12-20',
      meal_slot: 'breakfast',
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('submits from-slot capture via createSavedMeal when items are edited before saving', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      from_date: '2026-12-20',
      from_slot: 'breakfast',
    });

    mockFetch
      .mockResolvedValueOnce(
        makeJsonResponse(
          200,
          makeDiaryDay([makeDiaryEntry({ id: 'entry-1', food_name: 'Rolled Oats', quantity_g: 80 })]),
        ),
      )
      .mockResolvedValueOnce(makeJsonResponse(201, makeSavedMealDetail({ name: 'Edited Oats' })));

    await render(
      <TestProviders>
        <NewSavedMealScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-item-0-quantity')).toBeTruthy();
    });

    await fireEvent.changeText(screen.getByTestId('saved-meal-name-input'), 'Edited Oats');
    await fireEvent.changeText(screen.getByTestId('saved-meal-item-0-quantity'), '120');
    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));

    await waitFor(() => {
      expect(captured).toHaveLength(2);
    });
    expect(captured[1].url).toMatch(/\/v1\/nutrition\/saved-meals$/);
    expect(captured[1].method).toBe('POST');
    expect(captured[1].body).toEqual({
      name: 'Edited Oats',
      items: [
        {
          source_type: 'custom',
          custom_food_id: 'cf-1',
          quantity_g: 120,
          snapshot: {
            food_name: 'Rolled Oats',
            brand: 'Elumia Pantry',
            barcode: null,
            calories_kcal_100g: 380,
            protein_g_100g: 13,
            carbs_g_100g: 66,
            fat_g_100g: 7,
          },
        },
      ],
    });
  });

  it('keeps Custom Foods pickable in FoodPickerModal when Open Food Facts returns 503', async () => {
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        return makeJsonResponse(200, makeCustomFoodList([makeCustomFood()]));
      }
      if (url.includes('/v1/nutrition/foods/search')) {
        return makeJsonResponse(503, {
          error: {
            code: 'external_service_unavailable',
            message: 'Open Food Facts unavailable',
            details: null,
          },
        });
      }
      return makeJsonResponse(404, {});
    });

    await render(
      <TestProviders>
        <NewSavedMealScreen />
      </TestProviders>,
    );

    await fireEvent.press(screen.getByTestId('saved-meal-add-food-button'));
    await fireEvent.changeText(screen.getByTestId('saved-meal-picker-search-input'), 'whey');
    await fireEvent(screen.getByTestId('saved-meal-picker-search-input'), 'submitEditing');

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-picker-off-error-message').props.children).toBe(
        'Open Food Facts unavailable',
      );
    });
    expect(screen.getByTestId('saved-meal-picker-custom-item-cf-1')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('saved-meal-picker-custom-item-cf-1'));
    expect(screen.getByTestId('saved-meal-item-0-name').props.children).toBe('Whey Isolate');
  });

  it('shows <= 30 cap notice for > 30-item slot capture, blocks submit until trimmed, and submits via createSavedMeal', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      from_date: '2026-12-20',
      from_slot: 'breakfast',
    });

    const entries31 = Array.from({ length: 31 }, (_, idx) =>
      makeDiaryEntry({
        id: `entry-${idx + 1}`,
        food_name: `Slot Food ${idx + 1}`,
        custom_food_id: `cf-${idx + 1}`,
        quantity_g: 50,
      }),
    );

    mockFetch
      .mockResolvedValueOnce(makeJsonResponse(200, makeDiaryDay(entries31)))
      .mockResolvedValueOnce(makeJsonResponse(201, makeSavedMealDetail({ name: 'Trimmed Feast' })));

    await render(
      <TestProviders>
        <NewSavedMealScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-item-cap-notice')).toBeTruthy();
    });

    expect(screen.getByTestId('saved-meal-item-cap-notice-text').props.children).toContain(
      'Remove 1 item before saving',
    );
    expect(screen.getByTestId('saved-meal-save-button').props.accessibilityState).toMatchObject({
      disabled: true,
    });

    await fireEvent.changeText(screen.getByTestId('saved-meal-name-input'), 'Trimmed Feast');
    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));
    expect(captured).toHaveLength(1);

    // Trim 1 item down to 30
    await fireEvent.press(screen.getByTestId('saved-meal-item-30-remove'));

    expect(screen.queryByTestId('saved-meal-item-cap-notice')).toBeNull();
    expect(screen.getByTestId('saved-meal-save-button').props.accessibilityState).toMatchObject({
      disabled: false,
    });

    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));

    await waitFor(() => {
      expect(captured).toHaveLength(2);
    });
    expect(captured[1].url).toMatch(/\/v1\/nutrition\/saved-meals$/);
    expect(captured[1].method).toBe('POST');
    const body = captured[1].body as { name: string; items: { snapshot?: unknown }[] };
    expect(body.name).toBe('Trimmed Feast');
    expect(body.items).toHaveLength(30);
    expect(body.items[0].snapshot).toBeTruthy();
  });

  it('creates blank saved meal via Food Picker (Custom + OFF with 503 resilience), comma decimals, and reordering', async () => {
    const offResponse: FoodSearchResponse = {
      items: [
        {
          source_type: 'open_food_facts',
          custom_food_id: null,
          off_code: 'off-banana',
          food_name: 'Banana',
          brand: null,
          barcode: null,
          calories_kcal_100g: 89,
          protein_g_100g: 1.1,
          carbs_g_100g: 22.8,
          fat_g_100g: 0.3,
        },
      ],
    };

    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        return makeJsonResponse(200, makeCustomFoodList([makeCustomFood()]));
      }
      if (url.includes('/v1/nutrition/foods/search')) {
        return makeJsonResponse(200, offResponse);
      }
      if (url.endsWith('/v1/nutrition/saved-meals')) {
        return makeJsonResponse(201, makeSavedMealDetail({ name: 'Post-Workout Shake' }));
      }
      return makeJsonResponse(404, {});
    });

    await render(
      <TestProviders>
        <NewSavedMealScreen />
      </TestProviders>,
    );

    expect(screen.getByTestId('saved-meal-items-empty')).toBeTruthy();

    // Add Custom Food from picker
    await fireEvent.press(screen.getByTestId('saved-meal-add-food-button'));
    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-picker-custom-item-cf-1')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('saved-meal-picker-custom-item-cf-1'));
    expect(screen.getByTestId('saved-meal-item-0-name').props.children).toBe('Whey Isolate');

    // Add OFF Food from picker
    await fireEvent.press(screen.getByTestId('saved-meal-add-food-button'));
    await fireEvent.changeText(screen.getByTestId('saved-meal-picker-search-input'), 'banana');
    await fireEvent(screen.getByTestId('saved-meal-picker-search-input'), 'submitEditing');

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-picker-off-item-off-banana')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('saved-meal-picker-off-item-off-banana'));
    expect(screen.getByTestId('saved-meal-item-1-name').props.children).toBe('Banana');

    // Move Banana up before Whey Isolate, and set localized comma decimal quantity
    await fireEvent.press(screen.getByTestId('saved-meal-item-1-move-up'));
    expect(screen.getByTestId('saved-meal-item-0-name').props.children).toBe('Banana');
    expect(screen.getByTestId('saved-meal-item-1-name').props.children).toBe('Whey Isolate');

    await fireEvent.changeText(screen.getByTestId('saved-meal-item-1-quantity'), '35,5');
    await fireEvent.changeText(screen.getByTestId('saved-meal-name-input'), 'Post-Workout Shake');

    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));

    await waitFor(() => {
      expect(captured.some((req) => req.method === 'POST')).toBe(true);
    });

    const postReq = captured.find((req) => req.method === 'POST');
    expect(postReq?.body).toEqual({
      name: 'Post-Workout Shake',
      items: [
        {
          source_type: 'open_food_facts',
          off_code: 'off-banana',
          quantity_g: 100,
          snapshot: {
            food_name: 'Banana',
            brand: null,
            barcode: null,
            calories_kcal_100g: 89,
            protein_g_100g: 1.1,
            carbs_g_100g: 22.8,
            fat_g_100g: 0.3,
          },
        },
        {
          source_type: 'custom',
          custom_food_id: 'cf-1',
          quantity_g: 35.5,
        },
      ],
    });
  });

  it('preserves inline snapshot on existing custom-food items during PUT update (CUJ 4)', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'meal-1' });

    mockFetch
      .mockResolvedValueOnce(makeJsonResponse(200, makeSavedMealDetail()))
      .mockResolvedValueOnce(
        makeJsonResponse(
          200,
          makeSavedMealDetail({
            name: 'Updated Oats Bowl',
            updated_at: '2026-12-20T09:00:00Z',
          }),
        ),
      );

    await render(
      <TestProviders>
        <SavedMealDetailScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-name-input').props.value).toBe('Morning Oats Bowl');
    });

    await fireEvent.changeText(screen.getByTestId('saved-meal-name-input'), 'Updated Oats Bowl');
    await fireEvent.changeText(screen.getByTestId('saved-meal-item-0-quantity'), '125,5');
    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));

    await waitFor(() => {
      expect(captured).toHaveLength(2);
    });

    expect(captured[1].url).toMatch(/\/v1\/nutrition\/saved-meals\/meal-1$/);
    expect(captured[1].method).toBe('PUT');
    expect(captured[1].body).toEqual({
      name: 'Updated Oats Bowl',
      items: [
        {
          source_type: 'custom',
          custom_food_id: 'cf-historical',
          quantity_g: 125.5,
          snapshot: {
            food_name: 'Historical Oats',
            brand: 'Old Brand',
            barcode: '12345678',
            calories_kcal_100g: 360,
            protein_g_100g: 12,
            carbs_g_100g: 62,
            fat_g_100g: 6.5,
          },
        },
      ],
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('requires explicit confirmation before deleting and supports Apply on detail screen', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      id: 'meal-1',
      date: '2026-12-19',
      slot: 'lunch',
    });

    mockFetch
      .mockResolvedValueOnce(makeJsonResponse(200, makeSavedMealDetail()))
      .mockResolvedValueOnce(makeJsonResponse(201, makeDiaryDay([], '2026-12-19')))
      .mockResolvedValueOnce(makeJsonResponse(204, undefined));

    await render(
      <TestProviders>
        <SavedMealDetailScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-detail-apply-button')).toBeTruthy();
    });

    // Apply flow
    await fireEvent.press(screen.getByTestId('saved-meal-detail-apply-button'));
    expect(screen.getByTestId('apply-saved-meal-modal')).toBeTruthy();
    expect(screen.getByTestId('apply-meal-date-input').props.value).toBe('2026-12-19');
    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));

    await waitFor(() => {
      expect(captured).toHaveLength(2);
    });
    expect(captured[1].url).toMatch(/\/v1\/nutrition\/saved-meals\/meal-1\/apply$/);
    expect(captured[1].body).toEqual({
      entry_date: '2026-12-19',
      meal_slot: 'lunch',
    });
    expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition?view=diary&date=2026-12-19');

    // Delete confirmation flow (cancel then confirm)
    await fireEvent.press(screen.getByTestId('saved-meal-detail-delete-button'));
    expect(screen.getByTestId('saved-meal-delete-modal')).toBeTruthy();
    expect(captured).toHaveLength(2);

    await fireEvent.press(screen.getByTestId('saved-meal-delete-cancel'));
    expect(screen.queryByTestId('saved-meal-delete-modal')).toBeNull();
    expect(captured).toHaveLength(2);

    await fireEvent.press(screen.getByTestId('saved-meal-detail-delete-button'));
    await fireEvent.press(screen.getByTestId('saved-meal-delete-confirm'));

    await waitFor(() => {
      expect(captured).toHaveLength(3);
    });
    expect(captured[2].url).toMatch(/\/v1\/nutrition\/saved-meals\/meal-1$/);
    expect(captured[2].method).toBe('DELETE');
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('guards unsaved changes on Back and preserves editor state on validation, 409, and network errors', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'meal-1' });

    let hardwareBackCallback: (() => boolean) | undefined;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, listener) => {
      hardwareBackCallback = listener as () => boolean;
      return { remove: jest.fn() };
    });

    mockFetch
      .mockResolvedValueOnce(makeJsonResponse(200, makeSavedMealDetail()))
      .mockResolvedValueOnce(
        makeJsonResponse(409, {
          error: {
            code: 'conflict',
            message: 'A saved meal with this name already exists.',
            details: null,
          },
        }),
      )
      .mockRejectedValueOnce(new Error('Connection dropped'));

    await render(
      <TestProviders>
        <SavedMealDetailScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-name-input')).toBeTruthy();
    });

    // Validation error preserves modified item quantity
    await fireEvent.changeText(screen.getByTestId('saved-meal-name-input'), '   ');
    await fireEvent.changeText(screen.getByTestId('saved-meal-item-0-quantity'), '200');
    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));
    expect(screen.getByTestId('saved-meal-name-input-error')).toBeTruthy();
    expect(screen.getByTestId('saved-meal-item-0-quantity').props.value).toBe('200');
    expect(captured).toHaveLength(1);

    // 409 error preserves name & quantity
    await fireEvent.changeText(screen.getByTestId('saved-meal-name-input'), 'Duplicate Name');
    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));

    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-save-error-message').props.children).toBe(
        'A saved meal with this name already exists.',
      );
    });
    expect(screen.getByTestId('saved-meal-name-input').props.value).toBe('Duplicate Name');
    expect(screen.getByTestId('saved-meal-item-0-quantity').props.value).toBe('200');

    // Network error preserves state
    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));
    await waitFor(() => {
      expect(screen.getByTestId('saved-meal-save-error-message').props.children).toBe(
        'Connection dropped',
      );
    });
    expect(screen.getByTestId('saved-meal-name-input').props.value).toBe('Duplicate Name');
    expect(screen.getByTestId('saved-meal-item-0-quantity').props.value).toBe('200');

    // Unsaved changes guard blocks Back & hardware back
    await act(async () => {
      expect(hardwareBackCallback?.()).toBe(true);
    });
    expect(screen.getByTestId('saved-meal-discard-modal')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('saved-meal-discard-cancel'));
    expect(screen.queryByTestId('saved-meal-discard-modal')).toBeNull();
    expect(screen.getByTestId('saved-meal-name-input').props.value).toBe('Duplicate Name');

    await fireEvent.press(screen.getByTestId('saved-meal-back-button'));
    expect(screen.getByTestId('saved-meal-discard-modal')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('saved-meal-discard-confirm'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('ignores 401 responses without showing error banners', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'meal-1' });
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(401, {
        error: { code: 'unauthorized', message: 'Expired', details: null },
      }),
    );

    await render(
      <TestProviders>
        <SavedMealDetailScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(captured).toHaveLength(1);
    });
    expect(screen.queryByTestId('saved-meal-detail-load-error')).toBeNull();
  });
});
