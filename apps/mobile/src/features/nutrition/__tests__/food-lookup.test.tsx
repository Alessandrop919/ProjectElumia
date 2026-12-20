import type {
  BarcodeLookupResponse,
  CustomFoodListResponse,
  CustomFoodResponse,
  FoodCandidateResponse,
  FoodSearchResponse,
  NutritionDiaryEntryResponse,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import FoodLookupScreen from '@/app/(app)/nutrition/lookup';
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
    id: 'food-1',
    name: 'Rolled Oats',
    brand: 'Elumia Pantry',
    barcode: null,
    calories_kcal_100g: 380,
    protein_g_100g: 13.5,
    carbs_g_100g: 67.2,
    fat_g_100g: 6.5,
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
  };
}

function makeCustomFoodList(
  items: CustomFoodResponse[],
  overrides: Partial<CustomFoodListResponse> = {},
): CustomFoodListResponse {
  return {
    items,
    total: items.length,
    limit: 100,
    offset: 0,
    has_more: false,
    ...overrides,
  };
}

function makeOffCandidate(overrides: Partial<FoodCandidateResponse> = {}): FoodCandidateResponse {
  return {
    source_type: 'open_food_facts',
    custom_food_id: null,
    off_code: '4006381333931',
    food_name: 'Greek Yogurt 2%',
    brand: 'Fage',
    barcode: '4006381333931',
    calories_kcal_100g: 73,
    protein_g_100g: 9.7,
    carbs_g_100g: 3.6,
    fat_g_100g: 2,
    ...overrides,
  };
}

function makeDiaryEntry(
  overrides: Partial<NutritionDiaryEntryResponse> = {},
): NutritionDiaryEntryResponse {
  return {
    id: 'entry-1',
    entry_date: '2026-12-20',
    meal_slot: 'lunch',
    source_type: 'custom',
    custom_food_id: 'food-1',
    off_code: null,
    food_name: 'Rolled Oats',
    brand: 'Elumia Pantry',
    barcode: null,
    quantity_g: 100,
    calories_kcal_100g: 380,
    protein_g_100g: 13.5,
    carbs_g_100g: 67.2,
    fat_g_100g: 6.5,
    consumed: {
      calories_kcal: 380,
      protein_g: 13.5,
      carbs_g: 67.2,
      fat_g: 6.5,
    },
    created_at: '2026-12-20T12:00:00Z',
    updated_at: '2026-12-20T12:00:00Z',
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

describe('FoodLookupScreen', () => {
  const originalFetch = globalThis.fetch;
  const originalOS = Platform.OS;
  let mockFetch: jest.Mock;
  let captured: CapturedRequest[];
  let mockPush: jest.Mock;
  let mockReplace: jest.Mock;
  let mockBack: jest.Mock;
  let mockCanGoBack: jest.Mock;

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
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
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      date: '2026-12-20',
      slot: 'lunch',
    });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: { access_token: 'mock-access-token' } },
      error: null,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('guards Open Food Facts search on < 2 chars and keeps Custom Foods loggable when OFF returns 503', async () => {
    const customOats = makeCustomFood({ id: 'food-oats', name: 'Rolled Oats' });
    const offOats = makeOffCandidate({
      off_code: '001122334455',
      food_name: 'Instant Oats',
      brand: 'Quaker',
    });

    let offAttempts = 0;
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        return makeJsonResponse(200, makeCustomFoodList([customOats]));
      }
      if (url.includes('/v1/nutrition/foods/search')) {
        offAttempts += 1;
        if (offAttempts === 1) {
          return makeJsonResponse(503, {
            error: {
              code: 'external_service_unavailable',
              message: 'Open Food Facts is temporarily unavailable.',
            },
          });
        }
        return makeJsonResponse(200, { items: [offOats] } satisfies FoodSearchResponse);
      }
      if (url.includes('/v1/nutrition/diary/entries')) {
        return makeJsonResponse(201, makeDiaryEntry({ custom_food_id: 'food-oats', quantity_g: 125.5 }));
      }
      return makeJsonResponse(404, {});
    });

    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-oats')).toBeTruthy();
    });
    expect(screen.getByTestId('lookup-off-hint')).toBeTruthy();
    expect(captured.some((req) => req.url.includes('/v1/nutrition/foods/search'))).toBe(false);

    // 1-char query must NOT query Open Food Facts
    await fireEvent.changeText(screen.getByTestId('lookup-search-input'), 'o');
    await fireEvent(screen.getByTestId('lookup-search-input'), 'submitEditing');

    await waitFor(() => {
      expect(
        captured.filter((req) => req.url.includes('/v1/nutrition/custom-foods?search=o')).length,
      ).toBe(1);
    });
    expect(captured.some((req) => req.url.includes('/v1/nutrition/foods/search'))).toBe(false);

    // 2+ char query triggers OFF and handles 503 independently of Custom Foods
    await fireEvent.changeText(screen.getByTestId('lookup-search-input'), 'oa');
    await fireEvent(screen.getByTestId('lookup-search-input'), 'submitEditing');

    await waitFor(() => {
      expect(screen.getByTestId('lookup-off-error-message').props.children).toBe(
        'Open Food Facts is temporarily unavailable.',
      );
    });

    // Custom Food remains usable while OFF is in 503 error state
    expect(screen.getByTestId('lookup-custom-item-food-oats')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('lookup-custom-item-food-oats'));

    expect(screen.getByTestId('log-food-modal')).toBeTruthy();
    expect(screen.getByTestId('log-food-quantity-input').props.value).toBe('100');

    // Localized decimal comma updates preview and submits
    await fireEvent.changeText(screen.getByTestId('log-food-quantity-input'), '125,5');
    expect(screen.getByTestId('log-food-preview-kcal').props.children).toBe('477');

    await fireEvent.press(screen.getByTestId('log-food-submit-button'));

    await waitFor(() => {
      expect(captured.some((req) => req.url.includes('/v1/nutrition/diary/entries'))).toBe(true);
    });
    const postReq = captured.find((req) => req.url.includes('/v1/nutrition/diary/entries'));
    expect(postReq?.method).toBe('POST');
    expect(postReq?.body).toEqual({
      entry_date: '2026-12-20',
      meal_slot: 'lunch',
      item: {
        source_type: 'custom',
        custom_food_id: 'food-oats',
        quantity_g: 125.5,
      },
    });
    expect(mockBack).toHaveBeenCalledTimes(1);

    // Retrying OFF recovers results
    await fireEvent.press(screen.getByTestId('lookup-off-error-retry'));
    await waitFor(() => {
      expect(screen.getByTestId('lookup-off-item-001122334455')).toBeTruthy();
    });
  });

  it('renders Scan Barcode on native and navigates to scanner with date and slot', async () => {
    mockFetch.mockResolvedValue(makeJsonResponse(200, makeCustomFoodList([])));

    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-empty')).toBeTruthy();
    });
    expect(screen.getByTestId('lookup-scan-barcode-button')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('lookup-scan-barcode-button'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/nutrition/scanner?date=2026-12-20&slot=lunch');
  });

  it('omits Scan Barcode on Web while keeping manual EAN/UPC and + Custom Food', async () => {
    mockFetch.mockResolvedValue(makeJsonResponse(200, makeCustomFoodList([])));
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });

    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-empty')).toBeTruthy();
    });
    expect(screen.getByTestId('lookup-barcode-toggle-button')).toBeTruthy();
    expect(screen.queryByTestId('lookup-scan-barcode-button')).toBeNull();
    expect(screen.getByTestId('lookup-new-custom-food-button')).toBeTruthy();
  });

  it('validates manual EAN/UPC input, handles found=false with pre-filled Create Custom Food, and logs found=true OFF items', async () => {
    const offFood = makeOffCandidate({
      off_code: '4006381333931',
      food_name: 'Greek Yogurt 2%',
      brand: 'Fage',
      barcode: '4006381333931',
    });

    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        return makeJsonResponse(200, makeCustomFoodList([]));
      }
      if (url.includes('/v1/nutrition/foods/barcode/00001234')) {
        return makeJsonResponse(200, {
          barcode: '00001234',
          found: false,
          food: null,
          prefill_name: 'Protein Crisp',
          prefill_brand: 'Elumia Labs',
        } satisfies BarcodeLookupResponse);
      }
      if (url.includes('/v1/nutrition/foods/barcode/4006381333931')) {
        return makeJsonResponse(200, {
          barcode: '4006381333931',
          found: true,
          food: offFood,
          prefill_name: null,
          prefill_brand: null,
        } satisfies BarcodeLookupResponse);
      }
      if (url.includes('/v1/nutrition/diary/entries')) {
        return makeJsonResponse(
          201,
          makeDiaryEntry({
            source_type: 'open_food_facts',
            custom_food_id: null,
            off_code: '4006381333931',
            food_name: 'Greek Yogurt 2%',
            brand: 'Fage',
            barcode: '4006381333931',
          }),
        );
      }
      return makeJsonResponse(404, {});
    });

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-barcode-toggle-button')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('lookup-barcode-toggle-button'));

    // Invalid 9-digit barcode is blocked client-side
    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '123456789');
    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));
    expect(screen.getByTestId('lookup-barcode-input-error')).toBeTruthy();
    expect(captured.some((req) => req.url.includes('/foods/barcode/'))).toBe(false);

    // Not-found barcode shows "Barcode <code> not found" and Create Custom Food pre-fill
    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '00001234');
    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));

    await waitFor(() => {
      expect(screen.getByTestId('lookup-barcode-not-found-text').props.children).toBe(
        'Barcode 00001234 not found',
      );
    });

    await fireEvent.press(screen.getByTestId('lookup-barcode-create-custom-button'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    const pushedHref = String(mockPush.mock.calls[0][0]);
    expect(pushedHref).toContain('/(app)/nutrition/custom-foods/new?');
    const pushedParams = new URLSearchParams(pushedHref.split('?')[1]);
    expect(pushedParams.get('barcode')).toBe('00001234');
    expect(pushedParams.get('name')).toBe('Protein Crisp');
    expect(pushedParams.get('brand')).toBe('Elumia Labs');
    expect(pushedParams.get('return_to')).toBe('/(app)/nutrition/lookup?date=2026-12-20&slot=lunch');

    // Found barcode opens quantity logging sheet and submits OFF snapshot
    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '4006381333931');
    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));

    await waitFor(() => {
      expect(screen.getByTestId('log-food-modal')).toBeTruthy();
    });
    expect(screen.getByTestId('log-food-name').props.children).toBe('Greek Yogurt 2%');

    // Invalid quantities do not submit
    await fireEvent.changeText(screen.getByTestId('log-food-quantity-input'), '5001');
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));
    expect(screen.getByTestId('log-food-quantity-input-error')).toBeTruthy();
    expect(captured.some((req) => req.url.includes('/v1/nutrition/diary/entries'))).toBe(false);

    await fireEvent.changeText(screen.getByTestId('log-food-quantity-input'), '0');
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));
    expect(screen.getByTestId('log-food-quantity-input-error')).toBeTruthy();
    expect(captured.some((req) => req.url.includes('/v1/nutrition/diary/entries'))).toBe(false);

    // Valid quantity logs OFF entry with snapshot
    await fireEvent.changeText(screen.getByTestId('log-food-quantity-input'), '150');
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));

    await waitFor(() => {
      expect(captured.some((req) => req.url.includes('/v1/nutrition/diary/entries'))).toBe(true);
    });
    const postReq = captured.find((req) => req.url.includes('/v1/nutrition/diary/entries'));
    expect(postReq?.body).toEqual({
      entry_date: '2026-12-20',
      meal_slot: 'lunch',
      item: {
        source_type: 'open_food_facts',
        off_code: '4006381333931',
        quantity_g: 150,
        snapshot: {
          food_name: 'Greek Yogurt 2%',
          brand: 'Fage',
          barcode: '4006381333931',
          calories_kcal_100g: 73,
          protein_g_100g: 9.7,
          carbs_g_100g: 3.6,
          fat_g_100g: 2,
        },
      },
    });
  });

  it('debounces search input and ignores 401 responses during logout transitions', async () => {
    const customFood = makeCustomFood({ id: 'food-401', name: 'Skyr' });

    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        return makeJsonResponse(200, makeCustomFoodList([customFood]));
      }
      return makeJsonResponse(401, {
        error: { code: 'unauthorized', message: 'Unauthorized' },
      });
    });

    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-401')).toBeTruthy();
    });

    jest.useFakeTimers();
    await fireEvent.changeText(screen.getByTestId('lookup-search-input'), 'skyr');
    expect(captured.some((req) => req.url.includes('/v1/nutrition/foods/search'))).toBe(false);

    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    jest.useRealTimers();

    await waitFor(() => {
      expect(captured.some((req) => req.url.includes('/v1/nutrition/foods/search?q=skyr'))).toBe(
        true,
      );
    });
    expect(screen.queryByTestId('lookup-off-error')).toBeNull();
  });
});
