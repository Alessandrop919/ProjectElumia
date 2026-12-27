import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { type MealsDay, MealsSection, type MealsSectionProps } from '@/features/home/MealsSection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

type Slot = MealsDay['slots'][number];

const slot = (meal_slot: Slot['meal_slot'], foods: string[], calories_kcal = 0): Slot => ({
  meal_slot,
  entries: foods.map((food_name) => ({ food_name })),
  subtotal: { calories_kcal },
});

const LONG_NAME = 'Wholegrain sourdough bread with pumpkin seeds, sliced, from the bakery downtown';

const day = (slots: Slot[] = [], total = 0): MealsDay => ({
  today_date: '2026-12-25',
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
const onLogFood = jest.fn();
const onOpenDiary = jest.fn();

const tree = (props: Partial<MealsSectionProps>) => (
  <ThemeProvider>
    <MealsSection
      data={full}
      loading={false}
      error={null}
      retry={retry}
      onLogFood={onLogFood}
      onOpenDiary={onOpenDiary}
      {...props}
    />
  </ThemeProvider>
);

const show = (props: Partial<MealsSectionProps> = {}) => render(tree(props));

const row = (meal: string) => within(screen.getByTestId(`home-meal-${meal}`));
const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;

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

  it('opens food search on each meal and on the today date of the diary', async () => {
    await show();

    for (const meal of MEALS) {
      await fireEvent.press(screen.getByRole('button', { name: `Add to ${meal}` }));
      expect(onLogFood).toHaveBeenLastCalledWith(meal, '2026-12-25');
    }
    expect(onLogFood).toHaveBeenCalledTimes(4);
  });

  it('opens the diary', async () => {
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Open diary' }));

    expect(onOpenDiary).toHaveBeenCalledTimes(1);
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
