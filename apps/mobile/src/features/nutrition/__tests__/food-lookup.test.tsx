import type {
  BarcodeLookupResponse,
  CustomFoodListResponse,
  CustomFoodResponse,
  FoodCandidateResponse,
  FoodSearchResponse,
  NutritionDiaryEntryResponse,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter, useSegments } from 'expo-router';
import type { ReactNode } from 'react';
import * as ReactNative from 'react-native';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import FoodLookupScreen from '@/app/(app)/nutrition/lookup';
import { useDiaryChanges } from '@/features/nutrition/diary-changes';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { MIN_TOUCH_TARGET } from '@/ui/tokens';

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
  let mockDismiss: jest.Mock;
  let mockDismissTo: jest.Mock;

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');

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
    mockDismiss = jest.fn();
    mockDismissTo = jest.fn();

    (useSegments as jest.Mock).mockReturnValue(['(app)', 'nutrition', 'lookup']);
    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => undefined,
      getParent: () => undefined,
    });
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: mockReplace,
      dismiss: mockDismiss,
      dismissTo: mockDismissTo,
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

  it('renders First Light layout, accessible header and back button, and zero legacy markers', async () => {
    let resolveCustom!: (value: Response) => void;
    mockFetch.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveCustom = resolve;
        }),
    );

    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    expect(screen.getByTestId('lookup-custom-loading')).toBeOnTheScreen();

    await act(async () => {
      resolveCustom(makeJsonResponse(200, makeCustomFoodList([makeCustomFood({ id: 'food-1' })])));
    });

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-1')).toBeOnTheScreen();
    });

    expect(
      screen.getAllByRole('header').map((header) => header.props.children),
    ).toEqual(['Add food', 'Search and scan', 'Custom foods', 'Open Food Facts']);
    expect(screen.getByTestId('lookup-target-tag')).toHaveTextContent('Lunch · 2026-12-20');
    expect(screen.getByTestId('lookup-custom-item-food-1-badge')).toHaveTextContent('Custom');
    expect(screen.queryByText(/\[custom\]|\[off\]|LKP\.|LOG\.01|NUTRITION \/\/ FOOD LOOKUP/)).toBeNull();

    const backButton = screen.getByRole('button', { name: 'Back to nutrition diary' });
    expect(backButton).toBe(screen.getByTestId('lookup-back-button'));
    expect(backButton).toHaveStyle({ width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET });

    await fireEvent.press(backButton);
    expect(mockBack).toHaveBeenCalledTimes(1);

    mockCanGoBack.mockReturnValue(false);
    await fireEvent.press(backButton);
    expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition?view=diary&date=2026-12-20');
  });

  it('guards Open Food Facts search on < 2 chars, keeps Custom Foods loggable when OFF returns 503, and returns to diary on log', async () => {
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
        return makeJsonResponse(
          201,
          makeDiaryEntry({ custom_food_id: 'food-oats', quantity_g: 125.5 }),
        );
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

    // 2-char query triggers OFF and handles 503 independently of Custom Foods
    await fireEvent.changeText(screen.getByTestId('lookup-search-input'), 'oa');
    await fireEvent(screen.getByTestId('lookup-search-input'), 'submitEditing');

    await waitFor(() => {
      expect(screen.getByTestId('lookup-off-error')).toBeOnTheScreen();
    });
    expect(screen.getByText('Open Food Facts is temporarily unavailable.')).toBeOnTheScreen();

    // Custom Food remains usable while OFF is in 503 error state
    expect(screen.getByTestId('lookup-custom-item-food-oats')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('lookup-custom-item-food-oats'));

    expect(screen.getByTestId('log-food-modal')).toBeTruthy();
    expect(screen.getByTestId('log-food-quantity-input').props.value).toBe('100');

    // Localized decimal comma updates preview and submits via shared LogFoodSheet
    await fireEvent.changeText(screen.getByTestId('log-food-quantity-input'), '125,5');
    expect(screen.getByTestId('log-food-preview-kcal')).toHaveTextContent('477');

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
    expect(mockDismissTo).toHaveBeenCalledWith('/(app)/nutrition?view=diary&date=2026-12-20');

    // Retrying OFF recovers results
    await fireEvent.press(screen.getByTestId('lookup-off-error-retry'));
    await waitFor(() => {
      expect(screen.getByTestId('lookup-off-item-001122334455')).toBeTruthy();
    });
    expect(screen.getByTestId('lookup-off-item-001122334455-badge')).toHaveTextContent(
      'Open Food Facts',
    );
  });

  it('paginates Custom Foods with Load more, preserves loaded items on error, and reloads on focus', async () => {
    const firstPageItem = makeCustomFood({ id: 'food-1', name: 'Rolled Oats' });
    const secondPageItem = makeCustomFood({ id: 'food-2', name: 'Whey Isolate', brand: null });
    const refocusedItem = makeCustomFood({ id: 'food-3', name: 'Cottage Cheese' });

    let failSecondPage = false;
    let initialLoads = 0;

    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('offset=1')) {
        if (failSecondPage) {
          return makeJsonResponse(500, {
            error: { code: 'server_error', message: 'Failed to load next page.' },
          });
        }
        return makeJsonResponse(
          200,
          makeCustomFoodList([secondPageItem], { total: 2, limit: 100, offset: 1, has_more: false }),
        );
      }
      initialLoads += 1;
      if (initialLoads === 1) {
        return makeJsonResponse(
          200,
          makeCustomFoodList([firstPageItem], { total: 2, limit: 100, offset: 0, has_more: true }),
        );
      }
      return makeJsonResponse(
        200,
        makeCustomFoodList([firstPageItem, secondPageItem, refocusedItem], {
          total: 3,
          limit: 100,
          offset: 0,
          has_more: false,
        }),
      );
    });

    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-1')).toBeOnTheScreen();
    });
    expect(screen.getByTestId('lookup-custom-count')).toHaveTextContent('2 foods');
    expect(screen.getByTestId('lookup-custom-load-more')).toBeOnTheScreen();

    // Error on Load more preserves already-loaded first page items
    failSecondPage = true;
    await fireEvent.press(screen.getByTestId('lookup-custom-load-more'));
    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-error')).toBeOnTheScreen();
    });
    expect(screen.getByText('Failed to load next page.')).toBeOnTheScreen();
    expect(screen.getByTestId('lookup-custom-item-food-1')).toBeOnTheScreen();

    // Load more succeeds and appends page 2, hiding Load more when has_more is false
    failSecondPage = false;
    await fireEvent.press(screen.getByTestId('lookup-custom-load-more'));
    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-2')).toBeOnTheScreen();
    });
    expect(screen.queryByTestId('lookup-custom-error')).toBeNull();
    expect(screen.queryByTestId('lookup-custom-load-more')).toBeNull();

    // Focus reload refreshes Custom Foods (e.g., returning from custom-foods/new)
    const focusCalls = (useFocusEffect as jest.Mock).mock.calls;
    const latestFocusEffect = focusCalls[focusCalls.length - 1][0] as () => void;
    await act(async () => {
      latestFocusEffect();
    });

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-3')).toBeOnTheScreen();
    });
    expect(screen.getByTestId('lookup-custom-count')).toHaveTextContent('3 foods');
  });

  it('renders Scan barcode on native and navigates to scanner with date and slot', async () => {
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

  it('omits Scan barcode on Web while keeping manual EAN/UPC and New custom food', async () => {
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

  it('validates barcode boundaries (8/12/13/14 valid vs invalid), handles not-found prefill + return_to, and logs found OFF item via replace fallback', async () => {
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
      if (
        url.includes('/v1/nutrition/foods/barcode/00001234') ||
        url.includes('/v1/nutrition/foods/barcode/123456789012') ||
        url.includes('/v1/nutrition/foods/barcode/12345678901234')
      ) {
        const code = url.split('/').pop() ?? '';
        return makeJsonResponse(200, {
          barcode: code,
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
            quantity_g: 150,
          }),
        );
      }
      return makeJsonResponse(404, {});
    });

    // Exercise router.back fallback when dismissTo is unavailable (never duplicates diary via replace)
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: mockReplace,
      navigate: jest.fn(),
      back: mockBack,
      canGoBack: mockCanGoBack,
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

    // Invalid barcode lengths/characters are blocked client-side
    for (const invalid of ['1234567', '123456789', '12345678901', '123456789012345', '1234abcd']) {
      await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), invalid);
      await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));
      expect(screen.getByTestId('lookup-barcode-input-error')).toBeTruthy();
    }
    expect(captured.some((req) => req.url.includes('/foods/barcode/'))).toBe(false);

    // Valid 12-digit and 14-digit barcodes hit the API
    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '123456789012');
    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));
    await waitFor(() => {
      expect(screen.getByTestId('lookup-barcode-not-found-text')).toHaveTextContent(
        'Barcode 123456789012 not found',
      );
    });

    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '12345678901234');
    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));
    await waitFor(() => {
      expect(screen.getByTestId('lookup-barcode-not-found-text')).toHaveTextContent(
        'Barcode 12345678901234 not found',
      );
    });

    // Dismiss clears the not-found panel
    await fireEvent.press(screen.getByTestId('lookup-barcode-dismiss-button'));
    expect(screen.queryByTestId('lookup-barcode-not-found')).toBeNull();

    // Valid 8-digit not-found barcode shows prefill + Create custom food with return_to
    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '00001234');
    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));

    await waitFor(() => {
      expect(screen.getByTestId('lookup-barcode-not-found-text')).toHaveTextContent(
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

    // Valid 13-digit found barcode opens shared LogFoodSheet and submits OFF snapshot
    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '4006381333931');
    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));

    await waitFor(() => {
      expect(screen.getByTestId('log-food-modal')).toBeTruthy();
    });
    expect(screen.getByTestId('log-food-name')).toHaveTextContent('Greek Yogurt 2%');

    // Invalid quantities do not submit
    await fireEvent.changeText(screen.getByTestId('log-food-quantity-input'), '5001');
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));
    expect(screen.getByTestId('log-food-quantity-input-error')).toBeTruthy();
    expect(captured.some((req) => req.url.includes('/v1/nutrition/diary/entries'))).toBe(false);

    await fireEvent.changeText(screen.getByTestId('log-food-quantity-input'), '0');
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));
    expect(screen.getByTestId('log-food-quantity-input-error')).toBeTruthy();
    expect(captured.some((req) => req.url.includes('/v1/nutrition/diary/entries'))).toBe(false);

    // Valid quantity logs OFF entry with snapshot and falls back to router.back (no duplicate entry)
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
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('debounces search by 350ms and drops stale Custom Foods, OFF, and barcode responses', async () => {
    let resolveCustomFirst!: (value: Response) => void;
    let resolveCustomSecond!: (value: Response) => void;
    let resolveOffFirst!: (value: Response) => void;
    let resolveOffSecond!: (value: Response) => void;
    let resolveBarcodeFirst!: (value: Response) => void;

    let customCount = 0;
    let offCount = 0;
    let barcodeCount = 0;

    mockFetch.mockImplementation((input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        customCount += 1;
        if (customCount === 1) {
          return new Promise<Response>((resolve) => {
            resolveCustomFirst = resolve;
          });
        }
        return new Promise<Response>((resolve) => {
          resolveCustomSecond = resolve;
        });
      }
      if (url.includes('/v1/nutrition/foods/search')) {
        offCount += 1;
        if (offCount === 1) {
          return new Promise<Response>((resolve) => {
            resolveOffFirst = resolve;
          });
        }
        return new Promise<Response>((resolve) => {
          resolveOffSecond = resolve;
        });
      }
      if (url.includes('/v1/nutrition/foods/barcode/')) {
        barcodeCount += 1;
        return new Promise<Response>((resolve) => {
          resolveBarcodeFirst = resolve;
        });
      }
      return Promise.resolve(makeJsonResponse(404, {}));
    });

    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(customCount).toBe(1);
    });

    jest.useFakeTimers();
    await fireEvent.changeText(screen.getByTestId('lookup-search-input'), 'yogurt');
    await act(async () => {
      jest.advanceTimersByTime(349);
    });
    expect(captured.some((req) => req.url.includes('/v1/nutrition/foods/search'))).toBe(false);

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    jest.useRealTimers();

    await waitFor(() => {
      expect(customCount).toBe(2);
      expect(offCount).toBe(1);
    });

    // Trigger a newer OFF search while the first OFF request is still pending
    await fireEvent.changeText(screen.getByTestId('lookup-search-input'), 'oats');
    await fireEvent(screen.getByTestId('lookup-search-input'), 'submitEditing');

    await waitFor(() => {
      expect(offCount).toBe(2);
    });

    // Newer Custom Foods and OFF responses resolve first
    await act(async () => {
      resolveCustomSecond(
        makeJsonResponse(200, makeCustomFoodList([makeCustomFood({ id: 'custom-new', name: 'New Oats' })])),
      );
      resolveOffSecond(
        makeJsonResponse(200, {
          items: [makeOffCandidate({ off_code: 'off-new', food_name: 'New OFF Oats' })],
        } satisfies FoodSearchResponse),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-custom-new')).toBeOnTheScreen();
      expect(screen.getByTestId('lookup-off-item-off-new')).toBeOnTheScreen();
    });

    // Late older Custom Foods and OFF responses must NOT overwrite newer data
    await act(async () => {
      resolveCustomFirst(
        makeJsonResponse(200, makeCustomFoodList([makeCustomFood({ id: 'custom-stale', name: 'Stale Food' })])),
      );
      resolveOffFirst(
        makeJsonResponse(200, {
          items: [makeOffCandidate({ off_code: 'off-stale', food_name: 'Stale Yogurt' })],
        } satisfies FoodSearchResponse),
      );
    });

    expect(screen.queryByTestId('lookup-custom-item-custom-stale')).toBeNull();
    expect(screen.queryByTestId('lookup-off-item-off-stale')).toBeNull();
    expect(screen.getByTestId('lookup-custom-item-custom-new')).toBeOnTheScreen();
    expect(screen.getByTestId('lookup-off-item-off-new')).toBeOnTheScreen();

    // Duplicate barcode submit is blocked while lookup is in flight
    await fireEvent.press(screen.getByTestId('lookup-barcode-toggle-button'));
    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '00001234');
    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));

    await waitFor(() => {
      expect(barcodeCount).toBe(1);
    });
    expect(screen.getByTestId('lookup-barcode-submit-button')).toBeBusy();
    expect(screen.getByTestId('lookup-barcode-submit-button')).toBeDisabled();

    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));
    expect(barcodeCount).toBe(1);

    await act(async () => {
      resolveBarcodeFirst(
        makeJsonResponse(200, {
          barcode: '00001234',
          found: false,
          food: null,
          prefill_name: null,
          prefill_brand: null,
        } satisfies BarcodeLookupResponse),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('lookup-barcode-not-found-text')).toHaveTextContent(
        'Barcode 00001234 not found',
      );
    });
  });

  it('ignores 401 responses silently across Custom Foods, Open Food Facts, and barcode lookup', async () => {
    mockFetch.mockResolvedValue(
      makeJsonResponse(401, {
        error: { code: 'unauthorized', message: 'Unauthorized' },
      }),
    );

    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(captured.some((req) => req.url.includes('/v1/nutrition/custom-foods'))).toBe(true);
    });
    expect(screen.queryByTestId('lookup-custom-error')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('lookup-search-input'), 'skyr');
    await fireEvent(screen.getByTestId('lookup-search-input'), 'submitEditing');

    await waitFor(() => {
      expect(captured.some((req) => req.url.includes('/v1/nutrition/foods/search?q=skyr'))).toBe(
        true,
      );
    });
    expect(screen.queryByTestId('lookup-off-error')).toBeNull();

    await fireEvent.press(screen.getByTestId('lookup-barcode-toggle-button'));
    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '4006381333931');
    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));

    await waitFor(() => {
      expect(
        captured.some((req) => req.url.includes('/v1/nutrition/foods/barcode/4006381333931')),
      ).toBe(true);
    });
    expect(screen.queryByTestId('lookup-barcode-error')).toBeNull();
    expect(screen.queryByTestId('lookup-barcode-not-found')).toBeNull();
  });

  it('returns via router.back and notifies subscribers when opened from a meal page', async () => {
    const onDiaryChange = jest.fn();
    function Subscriber() {
      useDiaryChanges(onDiaryChange);
      return null;
    }

    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => ({
        index: 2,
        routes: [
          { name: 'index' },
          { name: 'meal', params: { date: '2026-12-20', slot: 'lunch', from: 'home' } },
          { name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } },
        ],
      }),
      getParent: () => undefined,
    });
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        return makeJsonResponse(200, makeCustomFoodList([makeCustomFood({ id: 'food-1' })]));
      }
      if (url.includes('/v1/nutrition/diary/entries')) {
        return makeJsonResponse(201, makeDiaryEntry());
      }
      return makeJsonResponse(404, {});
    });

    await render(
      <TestProviders>
        <Subscriber />
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-1')).toBeOnTheScreen();
    });
    await fireEvent.press(screen.getByTestId('lookup-custom-item-food-1'));
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));

    await waitFor(() => {
      expect(mockBack).toHaveBeenCalledTimes(1);
    });
    expect(mockDismissTo).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    expect(onDiaryChange).toHaveBeenCalledTimes(1);
  });

  it('returns to diary without duplicate stack entry when opened from diary or Home +', async () => {
    const onDiaryChange = jest.fn();
    function Subscriber() {
      useDiaryChanges(onDiaryChange);
      return null;
    }

    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => ({
        index: 1,
        routes: [
          { name: 'index' },
          { name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } },
        ],
      }),
      getParent: () => undefined,
    });
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        return makeJsonResponse(200, makeCustomFoodList([makeCustomFood({ id: 'food-1' })]));
      }
      if (url.includes('/v1/nutrition/diary/entries')) {
        return makeJsonResponse(201, makeDiaryEntry());
      }
      return makeJsonResponse(404, {});
    });

    await render(
      <TestProviders>
        <Subscriber />
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-1')).toBeOnTheScreen();
    });
    await fireEvent.press(screen.getByTestId('lookup-custom-item-food-1'));
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));

    await waitFor(() => {
      expect(mockDismissTo).toHaveBeenCalledWith('/(app)/nutrition?view=diary&date=2026-12-20');
    });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(onDiaryChange).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['valid date and slot', { date: '2026-12-20', slot: 'dinner' }, '2026-12-20', 'dinner'],
    ['invalid date falls back to today', { date: '2027-02-29', slot: 'snacks' }, null, 'snacks'],
    ['invalid slot falls back to breakfast', { date: '2026-12-20', slot: 'brunch' }, '2026-12-20', 'breakfast'],
  ])(
    'opens logged meal page via router.replace when there is no history (%s)',
    async (_label, routeParams, expectedDate, expectedSlot) => {
      const onDiaryChange = jest.fn();
      function Subscriber() {
        useDiaryChanges(onDiaryChange);
        return null;
      }

      mockCanGoBack.mockReturnValue(false);
      (useLocalSearchParams as jest.Mock).mockReturnValue(routeParams);
      mockFetch.mockImplementation(async (input: string | Request) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('/v1/nutrition/custom-foods')) {
          return makeJsonResponse(200, makeCustomFoodList([makeCustomFood({ id: 'food-1' })]));
        }
        if (url.includes('/v1/nutrition/diary/entries')) {
          return makeJsonResponse(201, makeDiaryEntry());
        }
        return makeJsonResponse(404, {});
      });

      await render(
        <TestProviders>
          <Subscriber />
          <FoodLookupScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('lookup-custom-item-food-1')).toBeOnTheScreen();
      });
      await fireEvent.press(screen.getByTestId('lookup-custom-item-food-1'));
      await fireEvent.press(screen.getByTestId('log-food-submit-button'));

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledTimes(1);
      });
      const replaced = String(mockReplace.mock.calls[0][0]);
      if (expectedDate) {
        expect(replaced).toBe(`/(app)/nutrition/meal?date=${expectedDate}&slot=${expectedSlot}`);
      } else {
        expect(replaced).toMatch(
          new RegExp(`^/\\(app\\)/nutrition/meal\\?date=\\d{4}-\\d{2}-\\d{2}&slot=${expectedSlot}$`),
        );
      }
      expect(mockBack).not.toHaveBeenCalled();
      expect(mockDismissTo).not.toHaveBeenCalled();
      expect(onDiaryChange).toHaveBeenCalledTimes(1);
    },
  );

  it('treats nutrition stack index 0 as no history even when router.canGoBack() is true inside Tabs', async () => {
    mockCanGoBack.mockReturnValue(true);
    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => ({
        index: 0,
        routes: [{ name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } }],
      }),
      getParent: () => undefined,
    });
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        return makeJsonResponse(200, makeCustomFoodList([makeCustomFood({ id: 'food-1' })]));
      }
      if (url.includes('/v1/nutrition/diary/entries')) {
        return makeJsonResponse(201, makeDiaryEntry());
      }
      return makeJsonResponse(404, {});
    });

    await render(
      <TestProviders>
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-1')).toBeOnTheScreen();
    });

    await fireEvent.press(screen.getByTestId('lookup-back-button'));
    expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition?view=diary&date=2026-12-20');
    expect(mockBack).not.toHaveBeenCalled();

    mockReplace.mockClear();
    await fireEvent.press(screen.getByTestId('lookup-custom-item-food-1'));
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition/meal?date=2026-12-20&slot=lunch');
    });
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockDismissTo).not.toHaveBeenCalled();
  });

  it('pops multi-hop lookup stack back to meal page via dismiss(2) after creating a custom food', async () => {
    const onDiaryChange = jest.fn();
    function Subscriber() {
      useDiaryChanges(onDiaryChange);
      return null;
    }

    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => ({
        index: 3,
        routes: [
          { name: 'index' },
          { name: 'meal', params: { date: '2026-12-20', slot: 'lunch', from: 'home' } },
          { name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } },
          { name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } },
        ],
      }),
      getParent: () => undefined,
    });
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/custom-foods')) {
        return makeJsonResponse(200, makeCustomFoodList([makeCustomFood({ id: 'food-1' })]));
      }
      if (url.includes('/v1/nutrition/diary/entries')) {
        return makeJsonResponse(201, makeDiaryEntry());
      }
      return makeJsonResponse(404, {});
    });

    await render(
      <TestProviders>
        <Subscriber />
        <FoodLookupScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('lookup-custom-item-food-1')).toBeOnTheScreen();
    });
    await fireEvent.press(screen.getByTestId('lookup-custom-item-food-1'));
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));

    await waitFor(() => {
      expect(mockDismiss).toHaveBeenCalledWith(2);
    });
    expect(mockDismissTo).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(onDiaryChange).toHaveBeenCalledTimes(1);
  });
});
