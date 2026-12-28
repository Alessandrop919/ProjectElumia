import type { FoodCandidateResponse, LibraryFoodResponse } from '@elumia/api-client';
import { listLibraryFoods, searchOpenFoodFacts } from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { SavedMealEditorView } from '@/features/nutrition/SavedMealEditorView';
import { SavedMealFoodPickerSheet } from '@/features/nutrition/SavedMealFoodPickerSheet';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return {
    ...actual,
    listLibraryFoods: jest.fn(),
    searchOpenFoodFacts: jest.fn(),
  };
});

const listFoods = listLibraryFoods as jest.Mock;
const searchOff = searchOpenFoodFacts as jest.Mock;
const onClose = jest.fn();
const onSelectFood = jest.fn();

const OATS: LibraryFoodResponse = {
  source_type: 'custom',
  custom_food_id: 'cf-1',
  off_code: null,
  food_name: 'Rolled Oats',
  brand: 'Elumia Pantry',
  barcode: null,
  calories_kcal_100g: 380,
  protein_g_100g: 13.5,
  carbs_g_100g: 67.2,
  fat_g_100g: 6.5,
  image_url: null,
  last_used_at: '2026-12-25T08:00:00Z',
};

const SPREAD: LibraryFoodResponse = {
  source_type: 'open_food_facts',
  custom_food_id: null,
  off_code: '3017624010701',
  food_name: 'Hazelnut spread',
  brand: 'Ferrero',
  barcode: '3017624010701',
  calories_kcal_100g: 539,
  protein_g_100g: 6.3,
  carbs_g_100g: 57.5,
  fat_g_100g: 30.9,
  image_url: 'https://images.openfoodfacts.org/images/products/spread.jpg',
  last_used_at: '2026-12-26T08:00:00Z',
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

  it('shows a skeleton, then the foods, asking for the first 100', async () => {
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
      /No foods yet/,
    );

    await type('zz');
    await advance(300);

    expect(screen.getByTestId('saved-meal-picker-custom-empty')).toHaveTextContent(
      /No matching foods/,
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
      oldCustom.resolve(ok([{ ...OATS, custom_food_id: 'cf-old' }]));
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

  it('lists library and custom foods with a photo or a drawing, and the licence', async () => {
    listFoods.mockResolvedValue(ok([SPREAD, OATS]));
    await render(sheet());
    await advance(0);

    const hidden = { includeHiddenElements: true };
    const library = 'saved-meal-picker-library-item-3017624010701';
    expect(screen.getByTestId(`${library}-thumb-image`, hidden)).toBeTruthy();
    expect(
      screen.getByTestId('saved-meal-picker-custom-item-cf-1-thumb-drawing', hidden),
    ).toBeTruthy();
    expect(
      screen.queryByTestId('saved-meal-picker-custom-item-cf-1-thumb-image', hidden),
    ).toBeNull();
    expect(screen.getByTestId(library)).toHaveTextContent(/Open Food Facts.*CC BY-SA/);
    expect(screen.getByTestId('saved-meal-picker-custom-item-cf-1')).not.toHaveTextContent(
      /CC BY-SA/,
    );
  });

  it.each([
    ['only the listed food', [], true],
    ['the listed food and another', [BANANA], false],
  ])('does not repeat a listed food when search returns %s', async (_name, others, empty) => {
    const spread: FoodCandidateResponse = {
      ...BANANA,
      off_code: SPREAD.off_code,
      food_name: SPREAD.food_name,
    };
    listFoods.mockResolvedValue(ok([SPREAD, OATS]));
    searchOff.mockResolvedValue(ok([spread, ...others]));
    await render(sheet());

    await type('spread');
    await advance(300);

    expect(
      screen.getByTestId('saved-meal-picker-library-item-3017624010701'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('saved-meal-picker-off-item-3017624010701')).toBeNull();
    expect(screen.queryByTestId('saved-meal-picker-off-item-off-banana') === null).toBe(empty);
    if (empty) {
      expect(screen.getByTestId('saved-meal-picker-off-empty')).toHaveTextContent(
        /No other Open Food Facts matches for "spread"\./,
      );
    } else {
      expect(screen.queryByTestId('saved-meal-picker-off-empty')).toBeNull();
    }
  });

  it.each([
    [
      'a library food',
      'saved-meal-picker-library-item-3017624010701',
      {
        source_type: 'open_food_facts',
        off_code: '3017624010701',
        quantity_g: 100,
        snapshot: {
          food_name: 'Hazelnut spread',
          brand: 'Ferrero',
          barcode: '3017624010701',
          calories_kcal_100g: 539,
          protein_g_100g: 6.3,
          carbs_g_100g: 57.5,
          fat_g_100g: 30.9,
        },
      },
    ],
    [
      'a custom food',
      'saved-meal-picker-custom-item-cf-1',
      { source_type: 'custom', custom_food_id: 'cf-1', quantity_g: 100 },
    ],
  ])('saves %s added from the list', async (_name, testID, item) => {
    listFoods.mockResolvedValue(ok([SPREAD, OATS]));
    const onSubmit = jest.fn().mockResolvedValue({});
    await render(
      <ThemeProvider>
        <SavedMealEditorView
          initialName="Snack"
          initialItems={[]}
          submitLabel="Create Meal"
          saveErrorFallback="Unable to create saved meal."
          onSubmit={onSubmit}
          onCancel={jest.fn()}
          onSuccess={jest.fn()}
        />
      </ThemeProvider>,
    );

    await fireEvent.press(screen.getByTestId('saved-meal-add-food-button'));
    await advance(0);
    await fireEvent.press(screen.getByTestId(testID));
    await fireEvent.press(screen.getByTestId('saved-meal-save-button'));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ items: [item] }));
  });

  it('closes from the close button without selecting', async () => {
    await render(sheet());

    await fireEvent.press(screen.getByTestId('saved-meal-picker-close-button'));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelectFood).not.toHaveBeenCalled();
  });
});
