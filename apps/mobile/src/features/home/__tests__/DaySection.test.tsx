import type { NutritionDailySummaryResponse } from '@elumia/api-client';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { DaySection, type DaySectionProps } from '@/features/home/DaySection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

const CONSUMED = { calories_kcal: 1360, protein_g: 92, carbs_g: 140, fat_g: 48 };
const TARGETS = {
  calories_kcal: 2000,
  protein_g: 150,
  carbs_g: 220,
  fat_g: 70,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

type Numbers = Partial<typeof CONSUMED>;

const summary = (consumed: Numbers = {}, targets: Numbers = {}): NutritionDailySummaryResponse => ({
  date: '2026-12-25',
  timezone: 'Europe/Rome',
  entry_count: 3,
  targets_configured: true,
  consumed: { ...CONSUMED, ...consumed },
  targets: { ...TARGETS, ...targets },
});

const noTargets: NutritionDailySummaryResponse = {
  ...summary(),
  targets_configured: false,
  targets: null,
};

const retry = jest.fn();
const onSetTargets = jest.fn();

const tree = (props: Partial<DaySectionProps>) => (
  <ThemeProvider>
    <DaySection
      data={summary()}
      loading={false}
      error={null}
      retry={retry}
      onSetTargets={onSetTargets}
      {...props}
    />
  </ThemeProvider>
);

const show = (props: Partial<DaySectionProps> = {}) => render(tree(props));

const expectMain = (number: string, caption: string, detail: string | null) => {
  expect(screen.getByTestId('home-day-number')).toHaveTextContent(number);
  expect(screen.getByTestId('home-day-caption')).toHaveTextContent(caption);
  if (detail === null) {
    expect(screen.queryByTestId('home-day-detail')).toBeNull();
  } else {
    expect(screen.getByTestId('home-day-detail')).toHaveTextContent(detail);
  }
};

const cell = (key: string) => screen.getByTestId(`home-nutrition-${key}`);
const moon = (key: string) => screen.getByTestId(`macro-target-${key}`);

describe('DaySection', () => {
  beforeEach(() => {
    retry.mockClear();
    onSetTargets.mockClear();
  });

  it.each([
    [0, '2,000', 'kcal left', '0 of 2,000 eaten'],
    [1999, '1', 'kcal left', '1,999 of 2,000 eaten'],
    [1999.4, '1', 'kcal left', '1,999 of 2,000 eaten'],
    [1999.5, '0', 'kcal left', '2,000 of 2,000 eaten'],
    [2000, '0', 'kcal left', '2,000 of 2,000 eaten'],
    [2000.4, '0', 'kcal left', '2,000 of 2,000 eaten'],
    [2000.5, '1', 'kcal over', '2,001 of 2,000 eaten'],
    [2001, '1', 'kcal over', '2,001 of 2,000 eaten'],
  ])('reads %d kilocalories of 2000', async (eaten, number, caption, detail) => {
    await show({ data: summary({ calories_kcal: eaten }) });

    expectMain(number, caption, detail);
  });

  it.each([
    ['protein', 'protein_g', 149, '1', 'g protein left', '149 of 150 g'],
    ['protein', 'protein_g', 150, '0', 'g protein left', '150 of 150 g'],
    ['protein', 'protein_g', 151, '1', 'g protein over', '151 of 150 g'],
    ['carbs', 'carbs_g', 219, '1', 'g carbs left', '219 of 220 g'],
    ['carbs', 'carbs_g', 220, '0', 'g carbs left', '220 of 220 g'],
    ['carbs', 'carbs_g', 221, '1', 'g carbs over', '221 of 220 g'],
    ['fat', 'fat_g', 69, '1', 'g fat left', '69 of 70 g'],
    ['fat', 'fat_g', 70, '0', 'g fat left', '70 of 70 g'],
    ['fat', 'fat_g', 71, '1', 'g fat over', '71 of 70 g'],
  ])('reads %s with %s at %d', async (key, field, eaten, number, caption, detail) => {
    await show({ data: summary({ [field]: eaten }) });

    await fireEvent.press(cell(key));

    expectMain(number, caption, detail);
  });

  it('rounds eaten and target before taking the difference', async () => {
    await show({ data: summary({ protein_g: 92.6 }, { protein_g: 150.4 }) });

    await fireEvent.press(cell('protein'));

    expectMain('57', 'g protein left', '93 of 150 g');
  });

  it('selects from the row and from the moon, and restores calories on a second press', async () => {
    await show();
    expectMain('640', 'kcal left', '1,360 of 2,000 eaten');

    await fireEvent.press(cell('protein'));
    expectMain('58', 'g protein left', '92 of 150 g');
    expect(cell('protein')).toBeSelected();
    expect(moon('protein')).toBeSelected();
    expect(screen.getByTestId('home-nutrition-protein-mark')).toBeOnTheScreen();

    await fireEvent.press(moon('protein'));
    expectMain('640', 'kcal left', '1,360 of 2,000 eaten');
    expect(cell('protein')).not.toBeSelected();

    await fireEvent.press(moon('fat'));
    expectMain('22', 'g fat left', '48 of 70 g');
    expect(cell('fat')).toBeSelected();

    await fireEvent.press(cell('carbs'));
    expectMain('80', 'g carbs left', '140 of 220 g');
    await fireEvent.press(cell('carbs'));
    expectMain('640', 'kcal left', '1,360 of 2,000 eaten');
  });

  it('shows what was eaten and one action to set targets without targets', async () => {
    await show({ data: noTargets });

    expectMain('1,360', 'kcal eaten', null);
    expect(screen.queryByTestId('day-planet-lit')).toBeNull();
    expect(screen.queryByTestId('macro-target-protein')).toBeNull();
    expect(cell('protein')).toHaveProp('aria-label', 'Protein, 92 grams eaten');
    await fireEvent.press(cell('protein'));
    expectMain('1,360', 'kcal eaten', null);
    await fireEvent.press(screen.getByRole('button', { name: 'Set targets' }));
    expect(onSetTargets).toHaveBeenCalledTimes(1);
  });

  it.each([
    [-1, '1,360', 'kcal eaten', null],
    [0, '1,360', 'kcal eaten', null],
    [1, '1,359', 'kcal over', '1,360 of 1 eaten'],
  ])('treats a calorie target of %d', async (target, number, caption, detail) => {
    await show({ data: summary({}, { calories_kcal: target }) });

    expectMain(number, caption, detail);
  });

  it.each(['protein', 'carbs', 'fat'] as const)('shows %s without a target', async (key) => {
    await show({ data: summary({}, { [`${key}_g`]: 0 }) });

    await fireEvent.press(cell(key));

    expectMain(String(CONSUMED[`${key}_g`]), `g ${key} eaten`, null);
  });

  it('names a macro over its target in words', async () => {
    await show({ data: summary({ fat_g: 71 }) });

    expect(cell('fat')).toHaveProp('accessibilityLabel', 'Fat, 71 of 70 grams, 1 over target');
    expect(screen.getByRole('header')).toHaveTextContent('Calories and macros today');
  });

  it('shows a busy skeleton while the first load runs', async () => {
    await show({ data: null, loading: true });

    expect(screen.getByTestId('home-nutrition-loading')).toBeBusy();
    expect(screen.queryByTestId('home-day-number')).toBeNull();
    expect(screen.queryByTestId('home-nutrition-error')).toBeNull();
  });

  it('shows the error with a retry in place of the content', async () => {
    await show({ data: null, error: 'Unable to load.' });

    expect(screen.getByTestId('home-nutrition-error')).toHaveTextContent(/Unable to load\./);
    expect(screen.queryByTestId('home-nutrition-loading')).toBeNull();
    expect(screen.queryByTestId('home-day-number')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('keeps the data on screen with an error, and while loading again', async () => {
    const { rerender } = await show({ error: 'Unable to load.' });

    expect(screen.getByTestId('home-nutrition-error')).toBeOnTheScreen();
    expectMain('640', 'kcal left', '1,360 of 2,000 eaten');

    await rerender(tree({ loading: true }));
    expectMain('640', 'kcal left', '1,360 of 2,000 eaten');
    expect(screen.queryByTestId('home-nutrition-loading')).toBeNull();
  });

  it('shows no error and no content when nothing came back without a message', async () => {
    await show({ data: null });

    expect(screen.queryByTestId('home-nutrition-error')).toBeNull();
    expect(screen.queryByTestId('home-nutrition-loading')).toBeNull();
    expect(screen.queryByTestId('home-day-number')).toBeNull();
  });

  it('uses today copy by default and past-day copy when isPastDay is true', async () => {
    const view = await show({ data: null, loading: true });
    expect(screen.getByRole('header')).toHaveTextContent('Calories and macros today');
    expect(screen.getByTestId('home-nutrition-loading')).toHaveProp(
      'aria-label',
      "Loading today's nutrition",
    );

    await view.rerender(tree({ data: null, loading: true, isPastDay: false }));
    expect(screen.getByRole('header')).toHaveTextContent('Calories and macros today');
    expect(screen.getByTestId('home-nutrition-loading')).toHaveProp(
      'aria-label',
      "Loading today's nutrition",
    );

    await view.rerender(tree({ data: null, loading: true, isPastDay: true }));
    expect(screen.getByRole('header')).toHaveTextContent('Calories and macros');
    expect(screen.getByRole('header')).not.toHaveTextContent(/today/i);
    expect(screen.getByTestId('home-nutrition-loading')).toHaveProp(
      'aria-label',
      'Loading nutrition',
    );
  });
});
