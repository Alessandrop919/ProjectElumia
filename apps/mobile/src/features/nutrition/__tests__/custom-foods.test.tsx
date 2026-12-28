import type {
  CustomFoodListResponse,
  CustomFoodResponse,
  LibraryFoodListResponse,
} from '@elumia/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import EditCustomFoodScreen from '@/app/(app)/nutrition/custom-foods/[id]';
import NewCustomFoodScreen from '@/app/(app)/nutrition/custom-foods/new';
import { CustomFoodsView } from '@/features/nutrition/CustomFoodsView';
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
    name: 'Greek Yogurt',
    brand: 'Elumia Dairy',
    barcode: '4006381333931',
    calories_kcal_100g: 59,
    protein_g_100g: 10.3,
    carbs_g_100g: 3.6,
    fat_g_100g: 0.4,
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
  };
}

function makeFoodListResponse(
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

function makeLibraryResponse(
  items: CustomFoodResponse[],
  overrides: Partial<LibraryFoodListResponse> = {},
): LibraryFoodListResponse {
  return {
    total: items.length,
    limit: 100,
    offset: 0,
    has_more: false,
    ...overrides,
    items: items.map((food) => ({
      source_type: 'custom',
      custom_food_id: food.id,
      off_code: null,
      food_name: food.name,
      brand: food.brand,
      barcode: food.barcode,
      calories_kcal_100g: food.calories_kcal_100g,
      protein_g_100g: food.protein_g_100g,
      carbs_g_100g: food.carbs_g_100g,
      fat_g_100g: food.fat_g_100g,
      image_url: null,
      last_used_at: food.updated_at,
    })),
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

describe('CustomFoodsView and custom-foods create/edit screens', () => {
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

  describe('NewCustomFoodScreen', () => {
    it('pre-fills barcode, name, and brand query params and submits localized decimals', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        barcode: '4006381333931',
        name: 'Protein Bar',
        brand: 'Elumia Labs',
      });

      mockFetch.mockResolvedValueOnce(
        makeJsonResponse(
          201,
          makeCustomFood({
            id: 'food-new',
            name: 'Protein Bar',
            brand: 'Elumia Labs',
            barcode: '4006381333931',
            calories_kcal_100g: 365.5,
            protein_g_100g: 31.25,
            carbs_g_100g: 28.4,
            fat_g_100g: 11.75,
          }),
        ),
      );

      await render(
        <TestProviders>
          <NewCustomFoodScreen />
        </TestProviders>,
      );

      expect(screen.getByTestId('custom-food-name-input').props.value).toBe('Protein Bar');
      expect(screen.getByTestId('custom-food-brand-input').props.value).toBe('Elumia Labs');
      expect(screen.getByTestId('custom-food-barcode-input').props.value).toBe('4006381333931');

      await fireEvent.changeText(screen.getByTestId('custom-food-calories-input'), '365,5');
      await fireEvent.changeText(screen.getByTestId('custom-food-protein-input'), '31,25');
      await fireEvent.changeText(screen.getByTestId('custom-food-carbs-input'), '28,4');
      await fireEvent.changeText(screen.getByTestId('custom-food-fat-input'), '11,75');

      await fireEvent.press(screen.getByTestId('custom-food-save-button'));

      await waitFor(() => {
        expect(captured).toHaveLength(1);
      });
      expect(captured[0].url).toMatch(/\/v1\/nutrition\/custom-foods$/);
      expect(captured[0].method).toBe('POST');
      expect(captured[0].body).toEqual({
        name: 'Protein Bar',
        brand: 'Elumia Labs',
        barcode: '4006381333931',
        calories_kcal_100g: 365.5,
        protein_g_100g: 31.25,
        carbs_g_100g: 28.4,
        fat_g_100g: 11.75,
      });
      expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it('normalizes empty brand and barcode strings to null on submit', async () => {
      mockFetch.mockResolvedValueOnce(
        makeJsonResponse(
          201,
          makeCustomFood({
            id: 'food-plain',
            name: 'Oats',
            brand: null,
            barcode: null,
            calories_kcal_100g: 389,
            protein_g_100g: 16.9,
            carbs_g_100g: 66.3,
            fat_g_100g: 6.9,
          }),
        ),
      );

      await render(
        <TestProviders>
          <NewCustomFoodScreen />
        </TestProviders>,
      );

      await fireEvent.changeText(screen.getByTestId('custom-food-name-input'), '  Oats  ');
      await fireEvent.changeText(screen.getByTestId('custom-food-brand-input'), '   ');
      await fireEvent.changeText(screen.getByTestId('custom-food-barcode-input'), '  ');
      await fireEvent.changeText(screen.getByTestId('custom-food-calories-input'), '389');
      await fireEvent.changeText(screen.getByTestId('custom-food-protein-input'), '16.9');
      await fireEvent.changeText(screen.getByTestId('custom-food-carbs-input'), '66.3');
      await fireEvent.changeText(screen.getByTestId('custom-food-fat-input'), '6.9');

      await fireEvent.press(screen.getByTestId('custom-food-save-button'));

      await waitFor(() => {
        expect(captured).toHaveLength(1);
      });
      expect(captured[0].body).toEqual({
        name: 'Oats',
        brand: null,
        barcode: null,
        calories_kcal_100g: 389,
        protein_g_100g: 16.9,
        carbs_g_100g: 66.3,
        fat_g_100g: 6.9,
      });
    });

    it('blocks submission for invalid 9-digit barcode and out-of-range macros', async () => {
      await render(
        <TestProviders>
          <NewCustomFoodScreen />
        </TestProviders>,
      );

      await fireEvent.changeText(screen.getByTestId('custom-food-name-input'), 'Bad Food');
      await fireEvent.changeText(screen.getByTestId('custom-food-barcode-input'), '123456789');
      await fireEvent.changeText(screen.getByTestId('custom-food-calories-input'), '1201');
      await fireEvent.changeText(screen.getByTestId('custom-food-protein-input'), '101');
      await fireEvent.changeText(screen.getByTestId('custom-food-carbs-input'), '-1');
      await fireEvent.changeText(screen.getByTestId('custom-food-fat-input'), '12');

      await fireEvent.press(screen.getByTestId('custom-food-save-button'));

      expect(captured).toHaveLength(0);
      expect(screen.getByTestId('custom-food-barcode-input-error')).toBeTruthy();
      expect(screen.getByTestId('custom-food-calories-input-error')).toBeTruthy();
      expect(screen.getByTestId('custom-food-protein-input-error')).toBeTruthy();
      expect(screen.getByTestId('custom-food-carbs-input-error')).toBeTruthy();
    });

    it('preserves entered form state on 409 duplicate conflict and ignores 401 logout', async () => {
      mockFetch.mockResolvedValueOnce(
        makeJsonResponse(409, {
          error: {
            code: 'conflict',
            message: 'A custom food with this barcode already exists.',
          },
        }),
      );

      await render(
        <TestProviders>
          <NewCustomFoodScreen />
        </TestProviders>,
      );

      await fireEvent.changeText(screen.getByTestId('custom-food-name-input'), 'Duplicate Whey');
      await fireEvent.changeText(screen.getByTestId('custom-food-brand-input'), 'Elumia');
      await fireEvent.changeText(screen.getByTestId('custom-food-barcode-input'), '1234567890123');
      await fireEvent.changeText(screen.getByTestId('custom-food-calories-input'), '400');
      await fireEvent.changeText(screen.getByTestId('custom-food-protein-input'), '80');
      await fireEvent.changeText(screen.getByTestId('custom-food-carbs-input'), '10');
      await fireEvent.changeText(screen.getByTestId('custom-food-fat-input'), '5');

      await fireEvent.press(screen.getByTestId('custom-food-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('custom-food-save-error')).toHaveTextContent(
          /A custom food with this barcode already exists\./,
        );
      });
      expect(screen.getByTestId('custom-food-name-input').props.value).toBe('Duplicate Whey');
      expect(screen.getByTestId('custom-food-brand-input').props.value).toBe('Elumia');
      expect(screen.getByTestId('custom-food-barcode-input').props.value).toBe('1234567890123');
      expect(screen.getByTestId('custom-food-calories-input').props.value).toBe('400');
      expect(screen.getByTestId('custom-food-protein-input').props.value).toBe('80');
      expect(mockBack).not.toHaveBeenCalled();

      mockFetch.mockResolvedValueOnce(
        makeJsonResponse(401, {
          error: { code: 'unauthorized', message: 'Unauthorized' },
        }),
      );

      await fireEvent.press(screen.getByTestId('custom-food-save-button'));

      await waitFor(() => {
        expect(captured).toHaveLength(2);
      });
      expect(screen.queryByTestId('custom-food-save-error')).toBeNull();
    });

    it('redirects to return_to when provided and falls back to Foods tab when canGoBack is false', async () => {
      mockCanGoBack.mockReturnValue(false);
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        barcode: '12345678',
        return_to: '/(app)/nutrition/lookup?slot=lunch',
      });
      mockFetch.mockResolvedValueOnce(
        makeJsonResponse(
          201,
          makeCustomFood({ id: 'food-rt', name: 'Snack', barcode: '12345678' }),
        ),
      );

      await render(
        <TestProviders>
          <NewCustomFoodScreen />
        </TestProviders>,
      );

      await fireEvent.changeText(screen.getByTestId('custom-food-name-input'), 'Snack');
      await fireEvent.changeText(screen.getByTestId('custom-food-calories-input'), '120');
      await fireEvent.changeText(screen.getByTestId('custom-food-protein-input'), '5');
      await fireEvent.changeText(screen.getByTestId('custom-food-carbs-input'), '15');
      await fireEvent.changeText(screen.getByTestId('custom-food-fat-input'), '4');

      await fireEvent.press(screen.getByTestId('custom-food-save-button'));

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition/lookup?slot=lunch');
      });

      await fireEvent.press(screen.getByTestId('custom-food-cancel-button'));
      expect(mockReplace).toHaveBeenLastCalledWith('/(app)/nutrition?view=foods');
    });
  });

  describe('EditCustomFoodScreen', () => {
    it('shows retryable not-found error when custom food is missing and supports multi-page lookup', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        id: 'food-page-2',
      });
      const firstPageItem = makeCustomFood({
        id: 'food-page-1',
        name: 'First Item',
      });
      const secondPageItem = makeCustomFood({
        id: 'food-page-2',
        name: 'Second Page Food',
      });

      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, makeFoodListResponse([firstPageItem])))
        .mockResolvedValueOnce(
          makeJsonResponse(
            200,
            makeFoodListResponse([firstPageItem], {
              total: 2,
              limit: 1,
              offset: 0,
              has_more: true,
            }),
          ),
        )
        .mockResolvedValueOnce(
          makeJsonResponse(
            200,
            makeFoodListResponse([secondPageItem], {
              total: 2,
              limit: 1,
              offset: 1,
              has_more: false,
            }),
          ),
        );

      await render(
        <TestProviders>
          <EditCustomFoodScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('custom-food-edit-load-error')).toHaveTextContent(
          /Custom food not found\./,
        );
      });

      await fireEvent.press(screen.getByTestId('custom-food-edit-load-error-retry'));

      await waitFor(() => {
        expect(screen.getByTestId('custom-food-name-input').props.value).toBe('Second Page Food');
      });
    });

    it('loads an existing custom food, updates it, and returns to the Foods view', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'food-1' });
      const existing = makeCustomFood({
        id: 'food-1',
        name: 'Greek Yogurt',
        brand: 'Elumia',
      });
      const updated = makeCustomFood({
        id: 'food-1',
        name: 'Greek Yogurt 0%',
        brand: null,
        barcode: null,
        calories_kcal_100g: 55,
      });

      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, makeFoodListResponse([existing])))
        .mockResolvedValueOnce(makeJsonResponse(200, updated));

      await render(
        <TestProviders>
          <EditCustomFoodScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('custom-food-name-input').props.value).toBe('Greek Yogurt');
      });

      await fireEvent.changeText(screen.getByTestId('custom-food-name-input'), 'Greek Yogurt 0%');
      await fireEvent.changeText(screen.getByTestId('custom-food-brand-input'), '');
      await fireEvent.changeText(screen.getByTestId('custom-food-barcode-input'), '');
      await fireEvent.changeText(screen.getByTestId('custom-food-calories-input'), '55');

      await fireEvent.press(screen.getByTestId('custom-food-save-button'));

      await waitFor(() => {
        expect(captured).toHaveLength(2);
      });
      expect(captured[1].url).toMatch(/\/v1\/nutrition\/custom-foods\/food-1$/);
      expect(captured[1].method).toBe('PUT');
      expect(captured[1].body).toEqual({
        name: 'Greek Yogurt 0%',
        brand: null,
        barcode: null,
        calories_kcal_100g: 55,
        protein_g_100g: 10.3,
        carbs_g_100g: 3.6,
        fat_g_100g: 0.4,
      });
      expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it('shows a heading, a named back button, and a skeleton during the first load', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'food-1' });
      mockFetch.mockReturnValue(new Promise(() => {}));

      await render(
        <TestProviders>
          <EditCustomFoodScreen />
        </TestProviders>,
      );

      expect(screen.getByRole('header', { name: 'Edit Custom Food' })).toBeTruthy();
      expect(screen.getByTestId('custom-food-edit-loading')).toBeTruthy();
      expect(screen.queryByTestId('custom-food-name-input')).toBeNull();

      await fireEvent.press(screen.getByRole('button', { name: 'Back to foods' }));
      expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it('shows no error and no form on 401', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'food-1' });
      mockFetch.mockResolvedValue(
        makeJsonResponse(401, {
          error: { code: 'unauthorized', message: 'Unauthorized' },
        }),
      );

      await render(
        <TestProviders>
          <EditCustomFoodScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.queryByTestId('custom-food-edit-loading')).toBeNull();
      });
      expect(screen.queryByTestId('custom-food-edit-load-error')).toBeNull();
      expect(screen.queryByTestId('custom-food-name-input')).toBeNull();
    });

    it('shows a failed load and recovers on retry', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'food-1' });
      mockFetch
        .mockResolvedValueOnce(
          makeJsonResponse(503, {
            error: { code: 'unavailable', message: 'Custom foods offline.' },
          }),
        )
        .mockResolvedValueOnce(makeJsonResponse(200, makeFoodListResponse([makeCustomFood()])));

      await render(
        <TestProviders>
          <EditCustomFoodScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('custom-food-edit-load-error')).toHaveTextContent(
          /Custom foods offline\./,
        );
      });
      expect(screen.queryByTestId('custom-food-edit-loading')).toBeNull();

      await fireEvent.press(screen.getByTestId('custom-food-edit-load-error-retry'));

      await waitFor(() => {
        expect(screen.getByTestId('custom-food-name-input').props.value).toBe('Greek Yogurt');
      });
      expect(screen.queryByTestId('custom-food-edit-load-error')).toBeNull();
    });

    it.each([
      ['finds a food on the page at offset 500', 500, true],
      ['never requests past offset 500', 600, false],
    ])('%s', async (_title, targetOffset, found) => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'target' });
      mockFetch.mockImplementation(async (input: string | Request) => {
        const url = new URL(typeof input === 'string' ? input : input.url);
        const offset = Number(url.searchParams.get('offset'));
        const items = Array.from({ length: 100 }, (_, index) =>
          makeCustomFood({ id: `food-${offset + index}` }),
        );
        if (offset === targetOffset) {
          items[0] = makeCustomFood({ id: 'target', name: 'Target Food' });
        }
        return makeJsonResponse(
          200,
          makeFoodListResponse(items, { total: 700, offset, has_more: true }),
        );
      });

      await render(
        <TestProviders>
          <EditCustomFoodScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.queryByTestId('custom-food-edit-loading')).toBeNull();
      });
      expect(captured.map((request) => new URL(request.url).searchParams.get('offset'))).toEqual([
        '0',
        '100',
        '200',
        '300',
        '400',
        '500',
      ]);
      expect(screen.queryByTestId('custom-food-name-input') !== null).toBe(found);
      expect(screen.queryByTestId('custom-food-edit-load-error') !== null).toBe(!found);
    });
  });

  describe('CustomFoodsView', () => {
    it('supports searching, navigating to new/edit, and delete confirmation preserving history copy', async () => {
      const yogurt = makeCustomFood({
        id: 'food-1',
        name: 'Greek Yogurt',
        brand: 'Elumia',
      });
      const oats = makeCustomFood({
        id: 'food-2',
        name: 'Rolled Oats',
        brand: null,
        barcode: null,
        calories_kcal_100g: 389,
        protein_g_100g: 16.9,
        carbs_g_100g: 66.3,
        fat_g_100g: 6.9,
      });

      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, makeLibraryResponse([yogurt, oats])))
        .mockResolvedValueOnce(makeJsonResponse(200, makeLibraryResponse([yogurt])))
        .mockResolvedValueOnce(makeJsonResponse(204, undefined));

      await render(
        <TestProviders>
          <CustomFoodsView />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('custom-food-name-food-1')).toBeTruthy();
        expect(screen.getByTestId('custom-food-name-food-2')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('custom-foods-new-button'));
      expect(mockPush).toHaveBeenCalledWith('/(app)/nutrition/custom-foods/new');

      await fireEvent.press(screen.getByTestId('custom-food-edit-food-1'));
      expect(mockPush).toHaveBeenCalledWith('/(app)/nutrition/custom-foods/food-1');

      const searchInput = screen.getByTestId('custom-foods-search-input');
      await fireEvent.changeText(searchInput, 'Yogurt');
      await fireEvent(searchInput, 'submitEditing');

      await waitFor(() => {
        expect(captured).toHaveLength(2);
      });
      expect(captured[1].url).toContain('/v1/nutrition/library?');
      expect(captured[1].url).toContain('search=Yogurt');

      await waitFor(() => {
        expect(screen.queryByTestId('custom-food-name-food-2')).toBeNull();
      });

      await fireEvent.press(screen.getByTestId('custom-food-delete-food-1'));
      expect(screen.getByTestId('custom-food-delete-surface')).toBeTruthy();
      expect(
        screen.getByText(
          'This removes the food from your Foods list. Past diary entries and Saved Meals keep their recorded values.',
        ),
      ).toBeTruthy();

      await fireEvent.press(screen.getByTestId('custom-food-delete-cancel'));
      expect(captured).toHaveLength(2);

      await fireEvent.press(screen.getByTestId('custom-food-delete-food-1'));
      await fireEvent.press(screen.getByTestId('custom-food-delete-confirm'));

      await waitFor(() => {
        expect(captured).toHaveLength(3);
      });
      expect(captured[2].url).toMatch(/\/v1\/nutrition\/custom-foods\/food-1$/);
      expect(captured[2].method).toBe('DELETE');

      await waitFor(() => {
        expect(screen.queryByTestId('custom-food-name-food-1')).toBeNull();
        expect(screen.getByTestId('custom-foods-empty')).toBeTruthy();
      });
    });

    it('supports pagination load-more and retryable load errors in dark theme', async () => {
      jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');
      const item1 = makeCustomFood({ id: 'food-1', name: 'Food One' });
      const item2 = makeCustomFood({ id: 'food-2', name: 'Food Two' });

      mockFetch
        .mockResolvedValueOnce(
          makeJsonResponse(503, {
            error: { code: 'unavailable', message: 'Custom foods offline.' },
          }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse(
            200,
            makeLibraryResponse([item1], {
              total: 2,
              limit: 1,
              offset: 0,
              has_more: true,
            }),
          ),
        )
        .mockResolvedValueOnce(
          makeJsonResponse(
            200,
            makeLibraryResponse([item2], {
              total: 2,
              limit: 1,
              offset: 1,
              has_more: false,
            }),
          ),
        );

      await render(
        <TestProviders>
          <CustomFoodsView />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('custom-foods-load-error')).toHaveTextContent(
          /Custom foods offline\./,
        );
      });

      await fireEvent.press(screen.getByTestId('custom-foods-load-error-retry'));

      await waitFor(() => {
        expect(screen.getByTestId('custom-food-name-food-1')).toBeTruthy();
        expect(screen.getByTestId('custom-foods-load-more-button')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('custom-foods-load-more-button'));

      await waitFor(() => {
        expect(screen.getByTestId('custom-food-name-food-2')).toBeTruthy();
        expect(screen.queryByTestId('custom-foods-load-more-button')).toBeNull();
      });
    });
  });
});
