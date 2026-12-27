import type { CustomFoodResponse, FoodCandidateResponse } from '@elumia/api-client';
import { listCustomFoods, searchOpenFoodFacts } from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { SavedMealFoodPickerSheet } from '@/features/nutrition/SavedMealFoodPickerSheet';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return {
    ...actual,
    listCustomFoods: jest.fn(),
    searchOpenFoodFacts: jest.fn(),
  };
});

const listFoods = listCustomFoods as jest.Mock;
const searchOff = searchOpenFoodFacts as jest.Mock;
const onClose = jest.fn();
const onSelectFood = jest.fn();

const OATS: CustomFoodResponse = {
  id: 'cf-1',
  name: 'Rolled Oats',
  brand: 'Elumia Pantry',
  barcode: null,
  calories_kcal_100g: 380,
  protein_g_100g: 13.5,
  carbs_g_100g: 67.2,
  fat_g_100g: 6.5,
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
};

const BANANA: FoodCandidateResponse = {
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
};

const ok = <Item,>(items: Item[]) => ({ data: { items }, response: { status: 200 } });
const unavailable = {
  error: { error: { code: 'off_unavailable', message: 'Open Food Facts is down.' } },
  response: { status: 503 },
};
const unauthorized = {
  error: { error: { code: 'unauthorized', message: 'Session expired.' } },
  response: { status: 401 },
};

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const sheet = (visible = true) => (
  <ThemeProvider>
    <SavedMealFoodPickerSheet visible={visible} onClose={onClose} onSelectFood={onSelectFood} />
  </ThemeProvider>
);

const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

const type = (text: string) =>
  fireEvent.changeText(screen.getByTestId('saved-meal-picker-search-input'), text);

const submit = () =>
  fireEvent(screen.getByTestId('saved-meal-picker-search-input'), 'submitEditing');

describe('SavedMealFoodPickerSheet', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    listFoods.mockResolvedValue(ok([OATS]));
    searchOff.mockResolvedValue(ok([BANANA]));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('loads nothing while hidden', async () => {
    await render(sheet(false));
    await advance(300);

    expect(screen.queryByTestId('saved-meal-food-picker-modal')).toBeNull();
    expect(listFoods).not.toHaveBeenCalled();
    expect(searchOff).not.toHaveBeenCalled();
  });

  it('shows a skeleton, then the custom foods, asking for the first 100', async () => {
    const first = deferred<unknown>();
    listFoods.mockReturnValue(first.promise);
    await render(sheet());

    expect(screen.getByTestId('saved-meal-picker-custom-loading')).toBeOnTheScreen();
    expect(listFoods.mock.calls[0][0].query).toEqual({
      search: undefined,
      limit: 100,
      offset: 0,
    });

    await act(async () => first.resolve(ok([OATS])));

    expect(screen.queryByTestId('saved-meal-picker-custom-loading')).toBeNull();
    expect(screen.getByTestId('saved-meal-picker-custom-badge-cf-1')).toHaveTextContent('Custom');
  });

  it('searches 300ms after the last keystroke, not at 299ms, with the trimmed query', async () => {
    await render(sheet());

    await type('ba');
    await advance(299);
    await type('  banana  ');
    await advance(299);
    expect(searchOff).not.toHaveBeenCalled();
    expect(listFoods).toHaveBeenCalledTimes(1);

    await advance(1);

    expect(searchOff).toHaveBeenCalledTimes(1);
    expect(searchOff.mock.calls[0][0].query).toEqual({ q: 'banana', limit: 20 });
    expect(listFoods.mock.calls[1][0].query.search).toBe('banana');
    expect(screen.getByTestId('saved-meal-picker-off-badge-off-banana')).toHaveTextContent(
      'Open Food Facts',
    );
  });

  it.each([
    ['b', 0],
    [' b ', 0],
    ['ba', 1],
    ['ban', 1],
  ])('searches Open Food Facts for %j %i time(s)', async (query, calls) => {
    await render(sheet());

    await type(query);
    await advance(300);

    expect(searchOff).toHaveBeenCalledTimes(calls);
  });

  it('searches at once on submit, without a second request when the debounce elapses', async () => {
    await render(sheet());

    await type('banana');
    await submit();
    expect(searchOff).toHaveBeenCalledTimes(1);

    await advance(300);
    expect(searchOff).toHaveBeenCalledTimes(1);
    expect(listFoods).toHaveBeenCalledTimes(2);
  });

  it('keeps custom foods pickable when Open Food Facts returns 503, and retries', async () => {
    searchOff.mockResolvedValueOnce(unavailable);
    await render(sheet());

    await type('banana');
    await advance(300);

    expect(screen.getByTestId('saved-meal-picker-off-error')).toHaveTextContent(
      /Open Food Facts is down\./,
    );
    expect(screen.queryByTestId('saved-meal-picker-off-empty')).toBeNull();
    expect(screen.getByTestId('saved-meal-picker-custom-item-cf-1')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('saved-meal-picker-off-error-retry'));

    expect(screen.queryByTestId('saved-meal-picker-off-error')).toBeNull();
    expect(screen.getByTestId('saved-meal-picker-off-item-off-banana')).toBeOnTheScreen();
  });

  it('keeps loaded custom foods when a reload fails', async () => {
    await render(sheet());
    await advance(0);
    listFoods.mockRejectedValueOnce(new Error('Network request failed'));

    await type('oats');
    await advance(300);

    expect(screen.getByTestId('saved-meal-picker-custom-error')).toHaveTextContent(
      /Network request failed/,
    );
    expect(screen.getByTestId('saved-meal-picker-custom-item-cf-1')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('saved-meal-picker-custom-error-retry'));
    expect(screen.queryByTestId('saved-meal-picker-custom-error')).toBeNull();
  });

  it('shows empty states for no results', async () => {
    listFoods.mockResolvedValue(ok([]));
    searchOff.mockResolvedValue(ok([]));
    await render(sheet());
    await advance(0);

    expect(screen.getByTestId('saved-meal-picker-custom-empty')).toHaveTextContent(
      /No custom foods yet/,
    );

    await type('zz');
    await advance(300);

    expect(screen.getByTestId('saved-meal-picker-custom-empty')).toHaveTextContent(
      /No matching custom foods/,
    );
    expect(screen.getByTestId('saved-meal-picker-off-empty')).toBeOnTheScreen();
  });

  it('drops stale responses from both sources', async () => {
    const oldCustom = deferred<unknown>();
    const oldOff = deferred<unknown>();
    listFoods.mockReturnValueOnce(oldCustom.promise);
    searchOff.mockReturnValueOnce(oldOff.promise);
    await render(sheet());

    await type('old');
    await advance(300);
    await type('new');
    await advance(300);

    await act(async () => {
      oldCustom.resolve(ok([{ ...OATS, id: 'cf-old' }]));
      oldOff.resolve(ok([{ ...BANANA, off_code: 'off-old' }]));
    });

    expect(screen.getByTestId('saved-meal-picker-custom-item-cf-1')).toBeOnTheScreen();
    expect(screen.queryByTestId('saved-meal-picker-custom-item-cf-old')).toBeNull();
    expect(screen.getByTestId('saved-meal-picker-off-item-off-banana')).toBeOnTheScreen();
    expect(screen.queryByTestId('saved-meal-picker-off-item-off-old')).toBeNull();
  });

  it('shows no error on 401', async () => {
    listFoods.mockResolvedValue(unauthorized);
    searchOff.mockResolvedValue(unauthorized);
    await render(sheet());

    await type('banana');
    await advance(300);

    expect(screen.queryByTestId('saved-meal-picker-custom-error')).toBeNull();
    expect(screen.queryByTestId('saved-meal-picker-off-error')).toBeNull();
  });

  it.each([
    ['saved-meal-picker-custom-item-cf-1', 'Add Rolled Oats, Custom', 'custom', 'cf-1'],
    [
      'saved-meal-picker-off-item-off-banana',
      'Add Banana, Open Food Facts',
      'open_food_facts',
      null,
    ],
  ])('selects %s and closes', async (testID, label, source, customId) => {
    await render(sheet());
    await type('banana');
    await advance(300);

    expect(screen.getByTestId(testID)).toHaveProp('accessibilityLabel', label);
    await fireEvent.press(screen.getByTestId(testID));

    expect(onSelectFood).toHaveBeenCalledWith(
      expect.objectContaining({ source_type: source, custom_food_id: customId }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes from the close button without selecting', async () => {
    await render(sheet());

    await fireEvent.press(screen.getByTestId('saved-meal-picker-close-button'));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelectFood).not.toHaveBeenCalled();
  });
});
