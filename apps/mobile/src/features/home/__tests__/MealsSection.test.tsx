import type {
  MeResponse,
  NutritionDiaryDayResponse,
  NutritionDiaryEntryResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useNavigation, useRouter } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(app)/home/index';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { type MealsDay, MealsSection, type MealsSectionProps } from '@/features/home/MealsSection';
import { notifyDiaryChanged } from '@/features/nutrition/diary-changes';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { MealFigure } from '@/ui/figures/MealFigure';

type Slot = MealsDay['slots'][number];

const slot = (meal_slot: Slot['meal_slot'], foods: string[], calories_kcal = 0): Slot => ({
  meal_slot,
  entries: foods.map((food_name) => ({ food_name })),
  subtotal: { calories_kcal },
});

const LONG_NAME = 'Wholegrain sourdough bread with pumpkin seeds, sliced, from the bakery downtown';

const day = (
  slots: Slot[] = [],
  total = 0,
  date = '2026-12-25',
  today_date = date,
): MealsDay => ({
  date,
  today_date,
  consumed: { calories_kcal: total },
  slots,
});

const full = day(
  [
    slot('breakfast', ['Greek yogurt', 'Oats', 'Banana'], 420),
    slot('lunch', [LONG_NAME], 1240),
    slot('dinner', []),
    slot('snacks', ['Whey'], 0),
  ],
  1660,
);

const retry = jest.fn();
const onOpenMeal = jest.fn();
const onLogFood = jest.fn();
const onOpenDiary = jest.fn();

const tree = (props: Partial<MealsSectionProps>) => (
  <ThemeProvider>
    <MealsSection
      data={full}
      loading={false}
      error={null}
      retry={retry}
      onOpenMeal={onOpenMeal}
      onLogFood={onLogFood}
      onOpenDiary={onOpenDiary}
      {...props}
    />
  </ThemeProvider>
);

const show = (props: Partial<MealsSectionProps> = {}) => render(tree(props));

const row = (meal: string) => within(screen.getByTestId(`home-meal-${meal}`));
const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;

const paths = (id: string) =>
  screen
    .getByTestId(id, { includeHiddenElements: true })
    .queryAll((node) => typeof node.props.d === 'string')
    .map((node) => node.props.d);

describe('MealsSection', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lists the four meals with food names and calories, or as empty', async () => {
    await show();

    expect(screen.getByRole('header')).toHaveTextContent('Meals');
    expect(screen.getByTestId('home-meals-total')).toHaveTextContent('1,660 kcal');
    expect(row('breakfast').getByText('Greek yogurt, Oats, Banana')).toBeOnTheScreen();
    expect(row('breakfast').getByText('420 kcal')).toBeOnTheScreen();
    expect(row('lunch').getByText(LONG_NAME)).toBeOnTheScreen();
    expect(row('lunch').getByText('1,240 kcal')).toBeOnTheScreen();
    expect(row('dinner').getByText('Nothing logged')).toBeOnTheScreen();
    expect(row('dinner').queryByText(/kcal/)).toBeNull();
    // A food of no calories is not an empty meal.
    expect(row('snacks').getByText('0 kcal')).toBeOnTheScreen();
  });

  it('draws the figure of each meal, hidden from screen readers', async () => {
    // The same drawings as the diary of Nutrition.
    const reference = await render(
      <ThemeProvider>
        {MEALS.map((meal) => (
          <MealFigure key={meal} testID={`reference-${meal}`} meal={meal} />
        ))}
      </ThemeProvider>,
    );
    const drawings = MEALS.map((meal) => paths(`reference-${meal}`));
    await reference.unmount();

    await show();

    MEALS.forEach((meal, index) => {
      expect(paths(`home-meal-${meal}-figure`)).toEqual(drawings[index]);
      expect(screen.queryByTestId(`home-meal-${meal}-figure`)).toBeNull();
    });
  });

  it('reads an empty day, also when a meal is missing from the response', async () => {
    await show({ data: day() });

    expect(screen.getByTestId('home-meals-total')).toHaveTextContent('0 kcal');
    for (const meal of MEALS) {
      expect(row(meal).getByText('Nothing logged')).toBeOnTheScreen();
    }
  });

  it.each([
    [419.4, '419 kcal'],
    [419.5, '420 kcal'],
    [-1, '0 kcal'],
  ])('rounds %d calories', async (calories, text) => {
    await show({ data: day([slot('lunch', ['Rice'], calories)]) });

    expect(row('lunch').getByText(text)).toBeOnTheScreen();
  });

  it('keeps meal open and + add as independent sibling controls across all four slots', async () => {
    await show();

    for (const meal of MEALS) {
      const openControl = screen.getByTestId(`home-meal-${meal}-open`);
      const addControl = screen.getByTestId(`home-meals-add-${meal}`);

      expect(openControl).not.toContainElement(addControl);
      expect(addControl).not.toContainElement(openControl);

      await fireEvent.press(openControl);
      expect(onOpenMeal).toHaveBeenLastCalledWith(meal, '2026-12-25');
      expect(onLogFood).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByRole('button', { name: `Add to ${meal}` }));
      expect(onLogFood).toHaveBeenLastCalledWith(meal, '2026-12-25');
      onLogFood.mockClear();
      onOpenMeal.mockClear();
    }
  });

  it('opens the diary with the loaded date or undefined before load', async () => {
    const view = await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Open diary' }));
    expect(onOpenDiary).toHaveBeenCalledTimes(1);
    expect(onOpenDiary).toHaveBeenLastCalledWith('2026-12-25');

    await view.rerender(tree({ data: null, loading: true }));
    await fireEvent.press(screen.getByRole('button', { name: 'Open diary' }));
    expect(onOpenDiary).toHaveBeenLastCalledWith(undefined);
  });

  it('uses data.date instead of today_date for meal pages, +, and Open diary, and falls back to today_date when date is omitted', async () => {
    const view = await show({
      data: day([slot('breakfast', ['Oats'], 300)], 300, '2026-12-20', '2026-12-25'),
    });

    await fireEvent.press(screen.getByTestId('home-meal-breakfast-open'));
    expect(onOpenMeal).toHaveBeenLastCalledWith('breakfast', '2026-12-20');

    await fireEvent.press(screen.getByTestId('home-meals-add-lunch'));
    expect(onLogFood).toHaveBeenLastCalledWith('lunch', '2026-12-20');

    await fireEvent.press(screen.getByRole('button', { name: 'Open diary' }));
    expect(onOpenDiary).toHaveBeenLastCalledWith('2026-12-20');

    await view.rerender(
      tree({
        data: {
          today_date: '2026-12-25',
          consumed: { calories_kcal: 300 },
          slots: [slot('breakfast', ['Oats'], 300)],
        },
      }),
    );

    await fireEvent.press(screen.getByTestId('home-meal-breakfast-open'));
    expect(onOpenMeal).toHaveBeenLastCalledWith('breakfast', '2026-12-25');
    await fireEvent.press(screen.getByTestId('home-meals-add-lunch'));
    expect(onLogFood).toHaveBeenLastCalledWith('lunch', '2026-12-25');
    await fireEvent.press(screen.getByRole('button', { name: 'Open diary' }));
    expect(onOpenDiary).toHaveBeenLastCalledWith('2026-12-25');
  });

  it('uses today loading copy by default and past-day loading copy when isPastDay is true', async () => {
    const view = await show({ data: null, loading: true });
    expect(screen.getByTestId('home-meals-loading')).toHaveProp(
      'aria-label',
      "Loading today's meals",
    );

    await view.rerender(tree({ data: null, loading: true, isPastDay: false }));
    expect(screen.getByTestId('home-meals-loading')).toHaveProp(
      'aria-label',
      "Loading today's meals",
    );

    await view.rerender(tree({ data: null, loading: true, isPastDay: true }));
    expect(screen.getByTestId('home-meals-loading')).toHaveProp(
      'aria-label',
      'Loading meals',
    );
  });

  it('shows a busy skeleton while the first load runs', async () => {
    await show({ data: null, loading: true });

    expect(screen.getByTestId('home-meals-loading')).toBeBusy();
    expect(screen.queryByTestId('home-meal-breakfast')).toBeNull();
    expect(screen.queryByTestId('home-meals-total')).toBeNull();
    expect(screen.queryByTestId('home-meals-error')).toBeNull();
    expect(screen.getByTestId('home-nutrition-diary-button')).toBeOnTheScreen();
  });

  it('shows the error with a retry in place of the list', async () => {
    await show({ data: null, error: 'Unable to load.' });

    expect(screen.getByTestId('home-meals-error')).toHaveTextContent(/Unable to load\./);
    expect(screen.queryByTestId('home-meals-loading')).toBeNull();
    expect(screen.queryByTestId('home-meal-breakfast')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('keeps the list on screen with an error, and while loading again', async () => {
    const { rerender } = await show({ error: 'Unable to load.' });

    expect(screen.getByTestId('home-meals-error')).toBeOnTheScreen();
    expect(screen.getByTestId('home-meal-breakfast')).toBeOnTheScreen();

    await rerender(tree({ loading: true }));
    expect(screen.getByTestId('home-meal-breakfast')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-meals-loading')).toBeNull();
  });
});

const SAFE_AREA = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const MOCK_SESSION = {
  access_token: 'mock-access-token',
  refresh_token: 'mock-refresh-token',
  expires_in: 3600,
  token_type: 'bearer',
  user: { id: '11111111-1111-1111-1111-111111111111', email: 'ada@example.com' },
} as unknown as Session;

const COMPLETED_ME: MeResponse = {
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

function jsonResponse(body: unknown): Response {
  const payload = JSON.stringify(body);
  return {
    ok: true,
    status: 200,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' ? 'application/json' : null,
    },
    text: async () => payload,
    json: async () => body,
  } as unknown as Response;
}

function diaryResponse(todayDate: string): NutritionDiaryDayResponse {
  const zero = { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  const makeEntry = (
    id: string,
    meal_slot: Slot['meal_slot'],
    food_name: string,
    kcal: number,
  ): NutritionDiaryEntryResponse => ({
    id,
    entry_date: todayDate,
    meal_slot,
    source_type: 'open_food_facts',
    custom_food_id: null,
    off_code: null,
    food_name,
    brand: null,
    barcode: null,
    image_url: null,
    quantity_g: 100,
    calories_kcal_100g: kcal,
    protein_g_100g: 10,
    carbs_g_100g: 20,
    fat_g_100g: 5,
    consumed: { calories_kcal: kcal, protein_g: 10, carbs_g: 20, fat_g: 5 },
    created_at: `${todayDate}T08:00:00Z`,
    updated_at: `${todayDate}T08:00:00Z`,
  });

  return {
    date: todayDate,
    today_date: todayDate,
    timezone: 'UTC',
    targets_configured: false,
    targets: null,
    consumed: { calories_kcal: 420, protein_g: 20, carbs_g: 40, fat_g: 10 },
    slots: [
      {
        meal_slot: 'breakfast',
        entries: [makeEntry('e-1', 'breakfast', 'Greek yogurt', 420)],
        subtotal: { calories_kcal: 420, protein_g: 20, carbs_g: 40, fat_g: 10 },
      },
      {
        meal_slot: 'lunch',
        entries: [],
        subtotal: zero,
      },
      {
        meal_slot: 'dinner',
        entries: [makeEntry('e-2', 'dinner', 'Herbal tea', 0)],
        subtotal: zero,
      },
      {
        meal_slot: 'snacks',
        entries: [],
        subtotal: zero,
      },
    ],
  };
}

describe('HomeScreen meal page navigation', () => {
  const originalFetch = globalThis.fetch;
  let mockNavigate: jest.Mock;
  let currentTodayDate: string;

  beforeEach(() => {
    jest.clearAllMocks();
    currentTodayDate = '2026-12-21';
    mockNavigate = jest.fn();

    (useRouter as jest.Mock).mockReturnValue({ navigate: mockNavigate, dismissAll: jest.fn() });
    (useNavigation as jest.Mock).mockReturnValue({
      getParent: () => ({ getState: () => ({ routes: [] }) }),
    });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });

    globalThis.fetch = jest.fn(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.endsWith('/v1/nutrition/diary')) {
        return jsonResponse(diaryResponse(currentTodayDate));
      }
      if (url.endsWith('/v1/workouts/summary')) {
        return jsonResponse({
          timezone: 'UTC',
          week_start_date: '2026-12-21',
          week_end_date: '2026-12-27',
          sessions_count: 0,
          total_volume_kg: 0,
          total_distance_km: 0,
          weekly_streak_weeks: 0,
          pr_count_this_week: 0,
          last_session: null,
        });
      }
      if (url.endsWith('/v1/workout-templates')) {
        return jsonResponse([]);
      }
      if (url.endsWith('/v1/observatory/weekly-briefing')) {
        return jsonResponse({
          timezone: 'UTC',
          week_start_date: '2026-12-21',
          week_end_date: '2026-12-27',
          is_current_week: true,
          alignment_score: null,
          previous_week_alignment_score: null,
          delta_vs_previous_week: null,
          training: {
            score: null,
            effective_weight_pct: 0,
            sessions_count: 0,
            weekly_workout_target: 4,
            total_volume_kg: 0,
            total_distance_km: 0,
            pr_count: 0,
          },
          nutrition: {
            score: null,
            effective_weight_pct: 0,
            targets_configured: false,
            logged_days: 0,
            elapsed_days: 1,
            avg_calories_kcal: null,
            target_calories_kcal: null,
            avg_protein_g: null,
            target_protein_g: null,
          },
          recovery: {
            score: null,
            effective_weight_pct: 0,
            sleep: { score: null, effective_weight_pct: 0, days_count: 0, avg_minutes: null },
            hrv: { score: null, effective_weight_pct: 0, days_count: 0, avg_ms: null, baseline_ms: null },
            steps: {
              score: null,
              effective_weight_pct: 0,
              days_count: 0,
              avg_steps: null,
              daily_step_target: 8000,
            },
          },
          days: [],
        });
      }
      if (url.endsWith('/v1/workouts?limit=20')) {
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0, has_more: false });
      }
      return jsonResponse(COMPLETED_ME);
    }) as unknown as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('opens each meal page with the loaded today_date and from=home while keeping + on food lookup', async () => {
    await render(
      <SafeAreaProvider initialMetrics={SAFE_AREA}>
        <GestureHandlerRootView>
          <ThemeProvider>
            <AuthProvider>
              <HomeScreen />
            </AuthProvider>
          </ThemeProvider>
        </GestureHandlerRootView>
      </SafeAreaProvider>,
    );

    await screen.findByTestId('home-meal-breakfast-open');
    expect(row('breakfast').getByText('420 kcal')).toBeOnTheScreen();
    expect(row('dinner').getByText('0 kcal')).toBeOnTheScreen();
    expect(row('lunch').getByText('Nothing logged')).toBeOnTheScreen();

    for (const meal of MEALS) {
      await fireEvent.press(screen.getByTestId(`home-meal-${meal}-open`));
      expect(mockNavigate).toHaveBeenLastCalledWith(
        `/(app)/nutrition/meal?date=2026-12-21&slot=${meal}&from=home`,
        { withAnchor: true },
      );

      await fireEvent.press(screen.getByTestId(`home-meals-add-${meal}`));
      expect(mockNavigate).toHaveBeenLastCalledWith(
        `/(app)/nutrition/lookup?date=2026-12-21&slot=${meal}`,
        { withAnchor: true },
      );
    }

    // Uses the updated loaded day after a diary reload rather than a stale date.
    currentTodayDate = '2026-12-22';
    await act(async () => {
      notifyDiaryChanged();
    });
    await waitFor(() => {
      expect(
        (globalThis.fetch as jest.Mock).mock.calls.filter(([input]) =>
          (typeof input === 'string' ? input : (input as Request).url).endsWith(
            '/v1/nutrition/diary',
          ),
        ).length,
      ).toBeGreaterThanOrEqual(2);
    });

    await fireEvent.press(screen.getByTestId('home-meal-breakfast-open'));
    expect(mockNavigate).toHaveBeenLastCalledWith(
      '/(app)/nutrition/meal?date=2026-12-22&slot=breakfast&from=home',
      { withAnchor: true },
    );
  });
});
