import type {
  NutritionDiaryDayResponse,
  NutritionDiaryEntryResponse,
  NutritionTargetsResponse,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import NutritionScreen from '@/app/(app)/nutrition/index';
import { notifyDiaryChanged } from '@/features/nutrition/diary-changes';
import { DiaryView } from '@/features/nutrition/DiaryView';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { ToastProvider } from '@/ui/primitives/Toast';

const INITIAL_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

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

function makeEntry(
  overrides: Partial<NutritionDiaryEntryResponse> = {},
): NutritionDiaryEntryResponse {
  return {
    id: 'entry-1',
    entry_date: '2026-12-20',
    meal_slot: 'breakfast',
    source_type: 'custom',
    custom_food_id: 'food-1',
    off_code: null,
    food_name: 'Greek Yogurt',
    brand: 'Elumia Dairy',
    barcode: null,
    quantity_g: 170,
    calories_kcal_100g: 59,
    protein_g_100g: 10.3,
    carbs_g_100g: 3.6,
    fat_g_100g: 0.4,
    consumed: {
      calories_kcal: 100.3,
      protein_g: 17.5,
      carbs_g: 6.1,
      fat_g: 0.7,
    },
    created_at: '2026-12-20T08:05:00Z',
    updated_at: '2026-12-20T08:05:00Z',
    ...overrides,
  };
}

function makeDiaryDay(
  overrides: Partial<NutritionDiaryDayResponse> = {},
): NutritionDiaryDayResponse {
  return {
    date: '2026-12-20',
    today_date: '2026-12-20',
    timezone: 'America/New_York',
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
    ...overrides,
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

describe('DiaryView and the Nutrition screen around it', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockPush: jest.Mock;
  let mockSetParams: jest.Mock;

  beforeEach(async () => {
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    mockPush = jest.fn();
    mockSetParams = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: jest.fn(),
      navigate: jest.fn(),
      back: jest.fn(),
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

  it('renders all 4 fixed meal summary rows when empty, offers Set targets without targets, and opens meal page or lookup', async () => {
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(
        200,
        makeDiaryDay({
          date: '2026-12-21',
          today_date: '2026-12-21',
          targets_configured: false,
        }),
      ),
    );

    await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('Today, 21 Dec');
    });

    expect(screen.getByRole('header', { name: 'Nutrition' })).toBeTruthy();
    expect(screen.queryByTestId('diary-jump-today-button')).toBeNull();

    const hidden = { includeHiddenElements: true };
    for (const [slotId, label] of [
      ['breakfast', 'Breakfast'],
      ['lunch', 'Lunch'],
      ['dinner', 'Dinner'],
      ['snacks', 'Snacks'],
    ] as const) {
      const row = screen.getByTestId(`diary-slot-${slotId}-open`);
      const addButton = screen.getByTestId(`diary-slot-${slotId}-add-food`);
      expect(row).toBeTruthy();
      expect(row).toContainElement(screen.getByText(label));
      expect(row).not.toContainElement(addButton);
      expect(screen.getByTestId(`diary-slot-${slotId}-subtotal`).props.children).toBe('0 kcal');
      expect(screen.queryByTestId(`diary-slot-${slotId}-photo-0`, hidden)).toBeNull();
      expect(screen.queryByTestId(`diary-slot-${slotId}-photos-overflow`)).toBeNull();
    }
    expect(screen.queryByText('Apply meal')).toBeNull();
    expect(screen.queryByText('Save as meal')).toBeNull();

    await fireEvent.press(screen.getByTestId('diary-targets-button'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/nutrition/targets');
    mockPush.mockClear();

    await fireEvent.press(screen.getByTestId('diary-configure-targets-button'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/nutrition/targets');

    await fireEvent.press(screen.getByTestId('diary-slot-lunch-add-food'));
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/nutrition/lookup?date=2026-12-21&slot=lunch');

    await fireEvent.press(screen.getByTestId('diary-slot-dinner-open'));
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/nutrition/meal?date=2026-12-21&slot=dinner');
  });

  it('navigates dates with Prev/Next and Jump to Today using server today_date', async () => {
    const requestedUrls: string[] = [];
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      requestedUrls.push(url);
      if (url.includes('date=2026-12-19')) {
        return makeJsonResponse(
          200,
          makeDiaryDay({
            date: '2026-12-19',
            today_date: '2026-12-20',
          }),
        );
      }
      if (url.includes('date=2026-12-20')) {
        return makeJsonResponse(
          200,
          makeDiaryDay({
            date: '2026-12-20',
            today_date: '2026-12-20',
          }),
        );
      }
      if (url.includes('date=2026-12-21')) {
        return makeJsonResponse(
          200,
          makeDiaryDay({
            date: '2026-12-21',
            today_date: '2026-12-20',
          }),
        );
      }
      return makeJsonResponse(
        200,
        makeDiaryDay({
          date: '2026-12-20',
          today_date: '2026-12-20',
        }),
      );
    });

    await render(
      <TestProviders>
        <DiaryView />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('Today, 20 Dec');
    });
    expect(screen.queryByTestId('diary-jump-today-button')).toBeNull();

    // Navigate backward -> shows non-today date and Jump to Today chip, and passes date to meal page.
    await fireEvent.press(screen.getByTestId('diary-prev-date-button'));
    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('19 Dec');
    });
    expect(screen.getByTestId('diary-jump-today-button')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('diary-slot-breakfast-open'));
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/nutrition/meal?date=2026-12-19&slot=breakfast');

    // Jump to Today queries the server's resolved today_date explicitly.
    await fireEvent.press(screen.getByTestId('diary-jump-today-button'));
    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('Today, 20 Dec');
    });
    expect(requestedUrls.some((url) => url.endsWith('/v1/nutrition/diary?date=2026-12-20'))).toBe(
      true,
    );
    expect(screen.queryByTestId('diary-jump-today-button')).toBeNull();

    // Navigate forward -> shows future date and Jump to Today chip.
    await fireEvent.press(screen.getByTestId('diary-next-date-button'));
    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('21 Dec');
    });
    expect(screen.getByTestId('diary-jump-today-button')).toBeTruthy();
  });

  it('displays configured targets with left and over readings, and summarizes populated meals without entry rows or slot actions', async () => {
    const breakfastEntry = makeEntry({
      id: 'entry-b1',
      meal_slot: 'breakfast',
      source_type: 'open_food_facts',
      food_name: 'Rolled Oats',
      brand: 'Quaker',
      quantity_g: 80,
      consumed: { calories_kcal: 300, protein_g: 10, carbs_g: 54, fat_g: 5 },
    });

    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(
        200,
        makeDiaryDay({
          targets_configured: true,
          targets: makeTargets({
            calories_kcal: 2000,
            protein_g: 150,
            carbs_g: 200,
            fat_g: 60,
          }),
          consumed: {
            calories_kcal: 2300,
            protein_g: 120.5,
            carbs_g: 225,
            fat_g: 55,
          },
          slots: [
            {
              meal_slot: 'breakfast',
              entries: [breakfastEntry],
              subtotal: { calories_kcal: 300, protein_g: 10, carbs_g: 54, fat_g: 5 },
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
        }),
      ),
    );

    await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('diary-intake-kcal').props.children).toBe('300');
    });

    expect(screen.getByTestId('diary-intake-caption').props.children).toBe('kcal over');
    expect(screen.getByTestId('diary-intake-detail').props.children).toBe('2,300 of 2,000 eaten');
    for (const [macro, label] of [
      ['protein', 'Protein, 121 of 150 grams'],
      ['carbs', 'Carbs, 225 of 200 grams, 25 over target'],
      ['fat', 'Fat, 55 of 60 grams'],
    ]) {
      expect(screen.getByTestId(`diary-intake-${macro}`)).toHaveProp('accessibilityLabel', label);
    }

    await fireEvent.press(screen.getByTestId('diary-intake-protein'));
    expect(screen.getByTestId('diary-intake-kcal').props.children).toBe('29');
    expect(screen.getByTestId('diary-intake-caption').props.children).toBe('g protein left');

    expect(screen.getByTestId('diary-slot-breakfast-subtotal').props.children).toBe('300 kcal');
    expect(
      screen.getByTestId('diary-slot-breakfast-photo-0-drawing', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByTestId('diary-slot-breakfast-photos-overflow')).toBeNull();
    expect(screen.queryByTestId('diary-entry-entry-b1')).toBeNull();
    expect(screen.queryByText('Rolled Oats')).toBeNull();
    expect(screen.queryByText('Apply meal')).toBeNull();
    expect(screen.queryByText('Save as meal')).toBeNull();

    await fireEvent.press(screen.getByTestId('diary-slot-breakfast-open'));
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/nutrition/meal?date=2026-12-20&slot=breakfast');

    await fireEvent.press(screen.getByTestId('diary-targets-button'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/nutrition/targets');
  });

  it('shows up to 3 photos and +1 overflow across 0, 1, 3, and 4 foods on NutritionScreen', async () => {
    const hidden = { includeHiddenElements: true };
    const photo = 'https://images.openfoodfacts.org/yogurt.jpg';
    const item = (id: string, image_url: string | null) =>
      makeEntry({ id, image_url });

    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(
        200,
        makeDiaryDay({
          date: '2026-12-20',
          today_date: '2026-12-20',
          slots: [
            {
              meal_slot: 'breakfast',
              entries: [],
              subtotal: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
            },
            {
              meal_slot: 'lunch',
              entries: [item('l1', photo)],
              subtotal: { calories_kcal: 100, protein_g: 10, carbs_g: 10, fat_g: 2 },
            },
            {
              meal_slot: 'dinner',
              entries: [item('d1', photo), item('d2', null), item('d3', photo)],
              subtotal: { calories_kcal: 300, protein_g: 30, carbs_g: 30, fat_g: 6 },
            },
            {
              meal_slot: 'snacks',
              entries: [item('s1', photo), item('s2', photo), item('s3', null), item('s4', photo)],
              subtotal: { calories_kcal: 400, protein_g: 40, carbs_g: 40, fat_g: 8 },
            },
          ],
        }),
      ),
    );

    await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('diary-slot-snacks-subtotal').props.children).toBe('400 kcal');
    });

    // 0 foods
    expect(screen.queryByTestId('diary-slot-breakfast-photo-0', hidden)).toBeNull();
    expect(screen.queryByTestId('diary-slot-breakfast-photos-overflow')).toBeNull();

    // 1 food
    expect(screen.getByTestId('diary-slot-lunch-photo-0-image', hidden)).toHaveProp('source', {
      uri: photo,
    });
    expect(screen.queryByTestId('diary-slot-lunch-photo-1', hidden)).toBeNull();
    expect(screen.queryByTestId('diary-slot-lunch-photos-overflow')).toBeNull();

    // 3 foods
    expect(screen.getByTestId('diary-slot-dinner-photo-2-image', hidden)).toHaveProp('source', {
      uri: photo,
    });
    expect(screen.queryByTestId('diary-slot-dinner-photo-3', hidden)).toBeNull();
    expect(screen.queryByTestId('diary-slot-dinner-photos-overflow')).toBeNull();

    // 4 foods
    expect(screen.getByTestId('diary-slot-snacks-photo-2-drawing', hidden)).toBeTruthy();
    expect(screen.queryByTestId('diary-slot-snacks-photo-3', hidden)).toBeNull();
    expect(screen.getByTestId('diary-slot-snacks-photos-overflow')).toHaveTextContent('+1');

    // Independent sibling controls
    await fireEvent.press(screen.getByTestId('diary-slot-snacks-add-food'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/nutrition/lookup?date=2026-12-20&slot=snacks');

    await fireEvent.press(screen.getByTestId('diary-slot-snacks-open'));
    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/nutrition/meal?date=2026-12-20&slot=snacks');
  });

  it('shows retryable error banner on 503 and ignores 401 on logout', async () => {
    let attempts = 0;
    mockFetch.mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) {
        return makeJsonResponse(503, {
          error: { code: 'unavailable', message: 'Diary offline.', details: null },
        });
      }
      if (attempts === 2) {
        return makeJsonResponse(200, makeDiaryDay());
      }
      return makeJsonResponse(401, {
        error: { code: 'unauthorized', message: 'Session expired.', details: null },
      });
    });

    await render(
      <TestProviders>
        <DiaryView />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('diary-error')).toHaveTextContent(/Diary offline\./);
    });

    await fireEvent.press(screen.getByTestId('diary-error-retry'));
    await waitFor(() => {
      expect(screen.queryByTestId('diary-error')).toBeNull();
      expect(screen.getByTestId('diary-date-label').props.children).toBe('Today, 20 Dec');
    });

    // Trigger focus refresh returning 401 -> no error banner shown.
    const focusEffect = jest.mocked(useFocusEffect).mock.calls.at(-1)![0];
    await act(async () => {
      focusEffect();
    });

    await waitFor(() => {
      expect(attempts).toBe(3);
    });
    expect(screen.queryByTestId('diary-error')).toBeNull();
  });

  it('clears local date selection when initialDate resets undefined -> 2026-12-19 -> undefined', async () => {
    const requestedUrls: string[] = [];
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      requestedUrls.push(url);
      if (url.includes('date=2026-12-19')) {
        return makeJsonResponse(
          200,
          makeDiaryDay({
            date: '2026-12-19',
            today_date: '2026-12-20',
          }),
        );
      }
      return makeJsonResponse(
        200,
        makeDiaryDay({
          date: '2026-12-20',
          today_date: '2026-12-20',
        }),
      );
    });

    const rendered = await render(
      <TestProviders>
        <DiaryView initialDate={undefined} />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('Today, 20 Dec');
    });

    // User steps back locally while initialDate is undefined.
    await fireEvent.press(screen.getByTestId('diary-prev-date-button'));
    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('19 Dec');
    });

    // URL param sync updates initialDate to '2026-12-19'.
    await rendered.rerender(
      <TestProviders>
        <DiaryView initialDate="2026-12-19" />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('19 Dec');
    });

    // Cross-tab Diary reset clears initialDate back to undefined -> must resolve today, not stale 2026-12-19.
    requestedUrls.length = 0;
    await rendered.rerender(
      <TestProviders>
        <DiaryView initialDate={undefined} />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('Today, 20 Dec');
    });
    expect(requestedUrls.some((url) => url.endsWith('/v1/nutrition/diary'))).toBe(true);
    expect(requestedUrls.some((url) => url.includes('date=2026-12-19'))).toBe(false);
  });

  it('steps from requestedDate during rapid double-prev taps before the first fetch resolves', async () => {
    const requestedUrls: string[] = [];
    let resolve19: ((value: Response) => void) | null = null;

    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      requestedUrls.push(url);
      if (url.includes('date=2026-12-19')) {
        return await new Promise<Response>((resolve) => {
          resolve19 = resolve;
        });
      }
      if (url.includes('date=2026-12-18')) {
        return makeJsonResponse(
          200,
          makeDiaryDay({
            date: '2026-12-18',
            today_date: '2026-12-20',
          }),
        );
      }
      return makeJsonResponse(
        200,
        makeDiaryDay({
          date: '2026-12-20',
          today_date: '2026-12-20',
        }),
      );
    });

    await render(
      <TestProviders>
        <DiaryView />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('Today, 20 Dec');
    });

    // Rapid double-prev taps before 2026-12-19 responds.
    await fireEvent.press(screen.getByTestId('diary-prev-date-button'));
    await fireEvent.press(screen.getByTestId('diary-prev-date-button'));

    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('18 Dec');
    });
    expect(requestedUrls.some((url) => url.endsWith('/v1/nutrition/diary?date=2026-12-18'))).toBe(
      true,
    );

    // Late resolution of stale 2026-12-19 request must not overwrite 2026-12-18.
    await act(async () => {
      resolve19?.(
        makeJsonResponse(
          200,
          makeDiaryDay({
            date: '2026-12-19',
            today_date: '2026-12-20',
          }),
        ),
      );
    });
    expect(screen.getByTestId('diary-date-label').props.children).toBe('18 Dec');
  });

  it('keeps the diary mounted across view switches so external changes still reload its date', async () => {
    const requestedUrls: string[] = [];
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      requestedUrls.push(url);
      if (url.includes('/v1/nutrition/saved-meals')) {
        return makeJsonResponse(200, []);
      }
      if (url.includes('date=2026-12-19')) {
        return makeJsonResponse(
          200,
          makeDiaryDay({
            date: '2026-12-19',
            today_date: '2026-12-20',
            slots: [{ meal_slot: 'breakfast', entries: [makeEntry()], subtotal: makeEntry().consumed }],
          }),
        );
      }
      return makeJsonResponse(
        200,
        makeDiaryDay({
          slots: [{ meal_slot: 'breakfast', entries: [makeEntry()], subtotal: makeEntry().consumed }],
        }),
      );
    });

    const rendered = await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('diary-slot-breakfast-open')).toBeTruthy();
    });
    expect(screen.getByTestId('nutrition-screen-side')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('diary-prev-date-button'));
    await waitFor(() => {
      expect(screen.getByTestId('diary-date-label').props.children).toBe('19 Dec');
    });

    (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'meals', date: '2026-12-19' });
    await rendered.rerender(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );
    expect(screen.queryByTestId('nutrition-panel-diary')).toBeNull();
    expect(screen.queryByTestId('nutrition-screen-side')).toBeNull();
    expect(screen.queryByTestId('diary-targets-button')).toBeNull();

    requestedUrls.length = 0;
    await act(async () => {
      notifyDiaryChanged();
    });
    await waitFor(() => {
      expect(requestedUrls.some((url) => url.endsWith('/v1/nutrition/diary?date=2026-12-19'))).toBe(
        true,
      );
    });
  });

  it('reloads the diary when the Diary view is selected again', async () => {
    let diaryReads = 0;
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/saved-meals')) {
        return makeJsonResponse(200, []);
      }
      diaryReads += 1;
      return makeJsonResponse(200, makeDiaryDay());
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'meals' });

    await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(diaryReads).toBeGreaterThan(0);
    });
    const before = diaryReads;

    await fireEvent.press(screen.getByTestId('nutrition-view-diary'));
    await waitFor(() => {
      expect(diaryReads).toBe(before + 1);
    });
  });

  it('reloads the mounted diary when entries change outside it', async () => {
    let diaryReads = 0;
    mockFetch.mockImplementation(async () => {
      diaryReads += 1;
      return makeJsonResponse(200, makeDiaryDay());
    });

    await render(
      <TestProviders>
        <NutritionScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('nutrition-panel-diary')).toBeTruthy();
      expect(diaryReads).toBeGreaterThan(0);
    });
    const before = diaryReads;

    await act(async () => {
      notifyDiaryChanged();
    });
    await waitFor(() => {
      expect(diaryReads).toBe(before + 1);
    });
  });
});
