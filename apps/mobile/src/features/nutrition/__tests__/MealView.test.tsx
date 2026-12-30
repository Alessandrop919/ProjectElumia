import type { NutritionDiaryDayResponse, NutritionDiaryEntryResponse } from '@elumia/api-client';
import {
  createNutritionDiaryEntry,
  deleteNutritionDiaryEntry,
  getNutritionDiaryDay,
  updateNutritionDiaryEntry,
} from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import * as ReactNative from 'react-native';
import { BackHandler, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import NutritionMealScreen from '@/app/(app)/nutrition/meal';
import { notifyDiaryChanged, useDiaryChanges } from '@/features/nutrition/diary-changes';
import { MealView, type MealViewProps } from '@/features/nutrition/MealView';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { EmptyFigure } from '@/ui/figures/EmptyFigure';
import { MealFigure } from '@/ui/figures/MealFigure';
import { ICON_PATHS } from '@/ui/primitives/Icon';
import { ToastProvider } from '@/ui/primitives/Toast';
import { dockHidden } from '@/ui/shell/Dock';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return {
    ...actual,
    createNutritionDiaryEntry: jest.fn(),
    deleteNutritionDiaryEntry: jest.fn(),
    getNutritionDiaryDay: jest.fn(),
    updateNutritionDiaryEntry: jest.fn(),
  };
});

const getMock = getNutritionDiaryDay as jest.Mock;
const createMock = createNutritionDiaryEntry as jest.Mock;
const deleteMock = deleteNutritionDiaryEntry as jest.Mock;
const updateMock = updateNutritionDiaryEntry as jest.Mock;

const push = jest.fn();
const replace = jest.fn();
const navigate = jest.fn();
const back = jest.fn();
const dismissAll = jest.fn();
const setParams = jest.fn();
const canGoBack = jest.fn(() => true);

const TODAY = '2026-12-20';
const ZERO = { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
const ENTRY: NutritionDiaryEntryResponse = {
  id: 'entry-1',
  entry_date: TODAY,
  meal_slot: 'breakfast',
  source_type: 'open_food_facts',
  custom_food_id: null,
  off_code: '4006381333931',
  food_name: 'Greek yogurt',
  brand: 'Fage',
  barcode: '4006381333931',
  image_url: 'https://images.openfoodfacts.org/yogurt.jpg',
  quantity_g: 200,
  calories_kcal_100g: 59,
  protein_g_100g: 10.2,
  carbs_g_100g: 3.6,
  fat_g_100g: 0.4,
  consumed: { calories_kcal: 118, protein_g: 20.4, carbs_g: 7.2, fat_g: 0.8 },
  created_at: '2026-12-20T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
};

function makeDay(overrides: Partial<NutritionDiaryDayResponse> = {}): NutritionDiaryDayResponse {
  return {
    date: TODAY,
    today_date: TODAY,
    timezone: 'Europe/Rome',
    targets_configured: true,
    targets: {
      calories_kcal: 2000,
      protein_g: 150,
      carbs_g: 220,
      fat_g: 70,
      created_at: '2026-12-01T08:00:00Z',
      updated_at: '2026-12-01T08:00:00Z',
    },
    consumed: { calories_kcal: 118, protein_g: 20.4, carbs_g: 7.2, fat_g: 0.8 },
    slots: [
      {
        meal_slot: 'breakfast',
        entries: [ENTRY],
        subtotal: { calories_kcal: 118, protein_g: 20.4, carbs_g: 7.2, fat_g: 0.8 },
      },
      { meal_slot: 'lunch', entries: [], subtotal: ZERO },
      { meal_slot: 'dinner', entries: [], subtotal: ZERO },
      { meal_slot: 'snacks', entries: [], subtotal: ZERO },
    ],
    ...overrides,
  };
}

const serveDays = (overrides: Partial<NutritionDiaryDayResponse> = {}) =>
  getMock.mockImplementation(async ({ query }) => ({
    data: makeDay({ date: query?.date ?? TODAY, ...overrides }),
  }));

function wrap(node: React.ReactNode) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <ToastProvider>{node}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

async function renderMealView(props: Partial<MealViewProps> = {}) {
  const onBack = props.onBack ?? jest.fn();
  const rendered = await render(
    wrap(<MealView date={TODAY} slot="breakfast" onBack={onBack} {...props} />),
  );
  await act(async () => {});
  return { ...rendered, onBack };
}

const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await act(async () => {});
};
const textOf = (testID: string) => screen.getByTestId(testID).props.children;

describe('MealView and /nutrition/meal route', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    jest.clearAllMocks();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    canGoBack.mockReturnValue(true);
    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => undefined,
      getParent: () => undefined,
    });
    (useRouter as jest.Mock).mockReturnValue({
      push,
      replace,
      navigate,
      back,
      dismissAll,
      setParams,
      canGoBack,
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({ date: TODAY, slot: 'breakfast' });
    serveDays();
    deleteMock.mockResolvedValue({ response: { ok: true, status: 204 } });
    createMock.mockResolvedValue({ data: ENTRY });
    updateMock.mockResolvedValue({ data: ENTRY });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('shows a loading skeleton before the day arrives and wires the Back action', async () => {
    getMock.mockReturnValue(new Promise(() => {}));
    const { onBack } = await renderMealView();

    expect(screen.getByTestId('meal-loading')).toBeTruthy();
    expect(textOf('meal-title')).toBe('Breakfast');
    expect(textOf('meal-date')).toBe('20 Dec');
    expect(screen.queryByTestId('meal-totals')).toBeNull();

    await press('meal-back-button');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('renders totals, foods, and all actions for a full meal', async () => {
    await renderMealView();

    expect(getMock).toHaveBeenCalledWith(expect.objectContaining({ query: { date: TODAY } }));
    expect(textOf('meal-title')).toBe('Breakfast');
    expect(textOf('meal-date')).toBe('Today, 20 Dec');
    expect(textOf('meal-total-kcal')).toBe('118 kcal');
    expect(textOf('meal-total-protein-value')).toBe('20.4g');
    expect(textOf('meal-total-carbs-value')).toBe('7.2g');
    expect(textOf('meal-total-fat-value')).toBe('0.8g');

    expect(screen.getByTestId('diary-entry-entry-1')).toBeTruthy();
    expect(screen.queryByTestId('meal-empty')).toBeNull();
    expect(screen.getByTestId('meal-add-food-button')).toBeTruthy();
    expect(screen.getByTestId('meal-apply-meal-button')).toBeTruthy();

    const saveButton = screen.getByRole('button', { name: 'Save as meal from breakfast' });
    expect(saveButton).toBeTruthy();
    expect(saveButton.queryAll((node) => node.props.d === ICON_PATHS.food)).not.toHaveLength(0);
  });

  it.each(['breakfast', 'lunch', 'dinner', 'snacks'] as const)(
    'draws the %s figure at the top of its page, hidden from screen readers',
    async (slot) => {
      const hidden = { includeHiddenElements: true };
      const pathsOf = (testID: string) =>
        screen
          .getByTestId(testID, hidden)
          .queryAll((node) => typeof node.props.d === 'string')
          .map((node) => node.props.d);
      await renderMealView({ slot });

      expect(screen.getByTestId('meal-figure', hidden)).toHaveProp('aria-hidden', true);
      const drawn = pathsOf('meal-figure');

      await render(wrap(<MealFigure testID="reference" meal={slot} />));
      expect(drawn).toEqual(pathsOf('reference'));
    },
  );

  it('uses the empty plate figure on a meal without foods', async () => {
    const hidden = { includeHiddenElements: true };
    const pathsOf = (testID: string) =>
      screen
        .getByTestId(testID, hidden)
        .queryAll((node) => typeof node.props.d === 'string')
        .map((node) => node.props.d);
    await renderMealView({ slot: 'lunch' });
    const drawn = pathsOf('meal-empty-figure');

    await render(wrap(<EmptyFigure testID="reference" kind="foods" />));
    expect(drawn).toEqual(pathsOf('reference'));
  });

  it('formats dates outside today and outside the current year', async () => {
    await renderMealView({ date: '2027-01-01', slot: 'dinner' });
    expect(textOf('meal-title')).toBe('Dinner');
    expect(textOf('meal-date')).toBe('1 Jan 2027');
  });

  it('renders an empty state, Add food, and Apply meal without Save as meal on an empty meal', async () => {
    await renderMealView({ slot: 'lunch' });

    expect(textOf('meal-title')).toBe('Lunch');
    expect(textOf('meal-total-kcal')).toBe('0 kcal');
    expect(textOf('meal-total-protein-value')).toBe('0g');
    expect(screen.getByTestId('meal-empty')).toBeTruthy();
    expect(screen.getByText('No foods logged in lunch')).toBeTruthy();
    expect(screen.getByTestId('meal-add-food-button')).toBeTruthy();
    expect(screen.getByTestId('meal-apply-meal-button')).toBeTruthy();
    expect(screen.queryByTestId('meal-save-meal-button')).toBeNull();

    await press('meal-add-food-button');
    expect(push).toHaveBeenLastCalledWith(`/(app)/nutrition/lookup?date=${TODAY}&slot=lunch`);

    await press('meal-apply-meal-button');
    expect(push).toHaveBeenLastCalledWith(
      `/(app)/nutrition?view=meals&apply_date=${TODAY}&apply_slot=lunch`,
    );
    expect(setParams).not.toHaveBeenCalled();
  });

  it('opens the expected address for each action on a full meal', async () => {
    await renderMealView({ slot: 'breakfast' });

    await press('meal-add-food-button');
    expect(push).toHaveBeenLastCalledWith(`/(app)/nutrition/lookup?date=${TODAY}&slot=breakfast`);

    await press('meal-apply-meal-button');
    expect(push).toHaveBeenLastCalledWith(
      `/(app)/nutrition?view=meals&apply_date=${TODAY}&apply_slot=breakfast`,
    );
    expect(setParams).not.toHaveBeenCalled();

    await press('meal-save-meal-button');
    expect(push).toHaveBeenLastCalledWith(
      `/(app)/nutrition/saved-meals/new?from_date=${TODAY}&from_slot=breakfast`,
    );
  });

  it('reloads the meal after editing an entry', async () => {
    await renderMealView();
    expect(getMock).toHaveBeenCalledTimes(1);

    await press('diary-entry-entry-1');
    expect(screen.getByTestId('edit-diary-entry-modal')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('edit-entry-quantity-input'), '300');
    const updatedEntry: NutritionDiaryEntryResponse = {
      ...ENTRY,
      quantity_g: 300,
      consumed: { calories_kcal: 177, protein_g: 30.6, carbs_g: 10.8, fat_g: 1.2 },
    };
    updateMock.mockResolvedValueOnce({ data: updatedEntry });
    serveDays({
      slots: [
        {
          meal_slot: 'breakfast',
          entries: [updatedEntry],
          subtotal: updatedEntry.consumed,
        },
        { meal_slot: 'lunch', entries: [], subtotal: ZERO },
        { meal_slot: 'dinner', entries: [], subtotal: ZERO },
        { meal_slot: 'snacks', entries: [], subtotal: ZERO },
      ],
    });

    await press('edit-entry-save-button');

    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: { entry_id: 'entry-1' },
        body: { quantity_g: 300, meal_slot: 'breakfast' },
      }),
    );
    expect(screen.queryByTestId('edit-diary-entry-modal')).toBeNull();
    expect(getMock).toHaveBeenCalledTimes(2);
    expect(textOf('meal-total-kcal')).toBe('177 kcal');
  });

  it('reloads after deleting an entry and restores it on Undo', async () => {
    await renderMealView();

    // Deleting the sole entry leaves breakfast empty.
    serveDays({
      slots: [
        { meal_slot: 'breakfast', entries: [], subtotal: ZERO },
        { meal_slot: 'lunch', entries: [], subtotal: ZERO },
        { meal_slot: 'dinner', entries: [], subtotal: ZERO },
        { meal_slot: 'snacks', entries: [], subtotal: ZERO },
      ],
    });

    await press('diary-entry-entry-1');
    await press('edit-entry-delete-button');

    expect(deleteMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: { entry_id: 'entry-1' } }),
    );
    expect(screen.queryByTestId('edit-diary-entry-modal')).toBeNull();
    expect(screen.getByTestId('meal-empty')).toBeTruthy();
    expect(screen.queryByTestId('meal-save-meal-button')).toBeNull();
    expect(getMock).toHaveBeenCalledTimes(2);

    // Undo restores the deleted entry and reloads the meal.
    serveDays();
    await press('toast-action');

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledTimes(3);
    expect(screen.getByTestId('diary-entry-entry-1')).toBeTruthy();
    expect(screen.getByTestId('meal-save-meal-button')).toBeTruthy();
  });

  it('notifies diary change subscribers when Undo runs after MealView unmounts', async () => {
    const onDiaryChange = jest.fn();
    function Subscriber() {
      useDiaryChanges(onDiaryChange);
      return null;
    }

    const rendered = await render(
      wrap(
        <>
          <Subscriber />
          <MealView date={TODAY} slot="breakfast" onBack={jest.fn()} />
        </>,
      ),
    );
    await act(async () => {});

    await press('diary-entry-entry-1');
    await press('edit-entry-delete-button');
    expect(screen.getByTestId('toast-action')).toBeTruthy();

    // Simulate navigating back so MealView unmounts while the root Toast remains visible.
    await rendered.rerender(wrap(<Subscriber />));
    await act(async () => {});

    await press('toast-action');

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(onDiaryChange).toHaveBeenCalledTimes(1);
  });

  it('shows a retryable load error, ignores 401 on refocus, and keeps data on focus error', async () => {
    getMock.mockResolvedValueOnce({
      error: { error: { code: 'unavailable', message: 'Meal offline.', details: null } },
      response: { status: 503 },
    });

    await renderMealView();
    expect(screen.getByText('Meal offline.')).toBeTruthy();
    expect(screen.queryByTestId('meal-loading')).toBeNull();

    await press('meal-error-retry');
    expect(screen.queryByTestId('meal-error')).toBeNull();
    expect(screen.getByTestId('diary-entry-entry-1')).toBeTruthy();

    const refocus = async () => {
      const effect = jest.mocked(useFocusEffect).mock.calls.at(-1)![0];
      await act(async () => {
        effect();
      });
    };

    getMock.mockResolvedValueOnce({ error: {}, response: { status: 401 } });
    await refocus();
    expect(getMock).toHaveBeenCalledTimes(3);
    expect(screen.queryByTestId('meal-error')).toBeNull();

    getMock.mockRejectedValueOnce(new Error('offline'));
    await refocus();
    expect(screen.getByTestId('meal-error')).toBeTruthy();
    expect(screen.getByTestId('diary-entry-entry-1')).toBeTruthy();
  });

  describe('/nutrition/meal route parameter validation and dock hiding', () => {
    it.each([
      ['2026-01-01', 'breakfast', 'Breakfast'],
      ['2026-02-28', 'lunch', 'Lunch'],
      ['2028-02-29', 'dinner', 'Dinner'],
      ['2026-12-31', 'snacks', 'Snacks'],
    ])('opens valid limit date %s and slot %s', async (date, slot, expectedTitle) => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ date, slot });

      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      expect(replace).not.toHaveBeenCalled();
      expect(getMock).toHaveBeenCalledWith(expect.objectContaining({ query: { date } }));
      expect(textOf('meal-title')).toBe(expectedTitle);
    });

    it.each([
      '2026-12-32',
      '2026-12-00',
      '2026-13-01',
      '2026-00-01',
      '2027-02-29',
      '2026-12-20T00:00:00Z',
      '',
    ])('falls back to diary when date %j is invalid and slot is valid', async (date) => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ date, slot: 'breakfast' });

      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      expect(replace).toHaveBeenCalledWith('/(app)/nutrition?view=diary');
      expect(getMock).not.toHaveBeenCalled();
    });

    it.each(['snack', 'BREAKFAST', 'brunch', ''])(
      'falls back to diary for that date when date is valid and slot %j is invalid',
      async (slot) => {
        (useLocalSearchParams as jest.Mock).mockReturnValue({ date: TODAY, slot });

        await render(wrap(<NutritionMealScreen />));
        await act(async () => {});

        expect(replace).toHaveBeenCalledWith(`/(app)/nutrition?view=diary&date=${TODAY}`);
        expect(getMock).not.toHaveBeenCalled();
      },
    );

    it('falls back to diary when both params are missing', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({});

      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      expect(replace).toHaveBeenCalledWith('/(app)/nutrition?view=diary');
      expect(getMock).not.toHaveBeenCalled();
    });

    it('goes back when history exists and falls back to diary when it does not', async () => {
      canGoBack.mockReturnValue(true);
      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      await press('meal-back-button');
      expect(back).toHaveBeenCalledTimes(1);
      expect(replace).not.toHaveBeenCalled();

      canGoBack.mockReturnValue(false);
      await press('meal-back-button');
      expect(replace).toHaveBeenCalledWith(`/(app)/nutrition?view=diary&date=${TODAY}`);
    });

    it('hides the dock on /(app)/nutrition/meal', () => {
      expect(dockHidden(['(app)', 'nutrition', 'meal'])).toBe(true);
    });

    it('reloads MealView when notifyDiaryChanged runs after an external add or apply', async () => {
      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});
      expect(getMock).toHaveBeenCalledTimes(1);

      await act(async () => {
        notifyDiaryChanged();
      });
      expect(getMock).toHaveBeenCalledTimes(2);
    });

    it('returns to Home without stacking when opened with from=home and drops stacked meal above diary', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        date: TODAY,
        slot: 'breakfast',
        from: 'home',
      });
      (useNavigation as jest.Mock).mockReturnValue({
        getState: () => ({
          index: 1,
          routes: [
            { name: 'index' },
            { name: 'meal', params: { date: TODAY, slot: 'breakfast', from: 'home' } },
          ],
        }),
        getParent: () => undefined,
      });

      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      await press('meal-back-button');
      expect(dismissAll).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/(app)/home');
      expect(back).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
    });

    it('returns to Home on from=home without calling dismissAll when there is no stack history', async () => {
      canGoBack.mockReturnValue(false);
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        date: TODAY,
        slot: 'breakfast',
        from: 'home',
      });

      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      await press('meal-back-button');
      expect(dismissAll).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith('/(app)/home');
      expect(back).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
    });

    it('intercepts Android hardware Back on from=home when focused, cleans up on unmount, and skips BackHandler on web', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      const remove = jest.fn();
      let hardwareCb: (() => boolean) | undefined;
      jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, cb) => {
        hardwareCb = cb as () => boolean;
        return { remove } as unknown as ReturnType<typeof BackHandler.addEventListener>;
      });

      (useLocalSearchParams as jest.Mock).mockReturnValue({
        date: TODAY,
        slot: 'breakfast',
        from: 'home',
      });

      const rendered = await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      expect(hardwareCb).toBeDefined();
      let handled = false;
      await act(async () => {
        handled = hardwareCb!();
      });
      expect(handled).toBe(true);
      expect(navigate).toHaveBeenCalledWith('/(app)/home');
      expect(back).not.toHaveBeenCalled();

      await rendered.unmount();
      expect(remove).toHaveBeenCalledTimes(1);

      // Web has no BackHandler.
      jest.clearAllMocks();
      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
      const addSpy = jest.spyOn(BackHandler, 'addEventListener');
      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});
      expect(addSpy).not.toHaveBeenCalled();
    });

    it('handles Android hardware Back when from !== home with and without history', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      let hardwareCb: (() => boolean) | undefined;
      jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, cb) => {
        hardwareCb = cb as () => boolean;
        return { remove: jest.fn() } as unknown as ReturnType<typeof BackHandler.addEventListener>;
      });

      canGoBack.mockReturnValue(true);
      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      expect(hardwareCb!()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();

      canGoBack.mockReturnValue(false);
      let handled = false;
      await act(async () => {
        handled = hardwareCb!();
      });
      expect(handled).toBe(true);
      expect(replace).toHaveBeenCalledWith(`/(app)/nutrition?view=diary&date=${TODAY}`);
    });

    it.each([
      ['exact home', 'home', true],
      ['capitalized Home', 'Home', false],
      ['diary', 'diary', false],
      ['empty string', '', false],
      ['missing', undefined, false],
      ['array starting with home', ['home', 'diary'], true],
      ['array starting with diary', ['diary', 'home'], false],
    ])('treats from=%s as fromHome=%s', async (_label, fromParam, expectHome) => {
      (useLocalSearchParams as jest.Mock).mockReturnValue(
        fromParam === undefined
          ? { date: TODAY, slot: 'breakfast' }
          : { date: TODAY, slot: 'breakfast', from: fromParam },
      );

      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      await press('meal-back-button');
      if (expectHome) {
        expect(navigate).toHaveBeenCalledWith('/(app)/home');
        expect(back).not.toHaveBeenCalled();
      } else {
        expect(back).toHaveBeenCalledTimes(1);
        expect(navigate).not.toHaveBeenCalled();
      }
    });

    it('still falls back to diary without registering BackHandler when date or slot is invalid even with from=home', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      const addSpy = jest.spyOn(BackHandler, 'addEventListener');
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        date: '2027-02-29',
        slot: 'breakfast',
        from: 'home',
      });

      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      expect(replace).toHaveBeenCalledWith('/(app)/nutrition?view=diary');
      expect(navigate).not.toHaveBeenCalled();
      expect(addSpy).not.toHaveBeenCalled();
    });

    it('replaces with diary on UI and Android hardware Back when nutrition stack index is 0 even if router.canGoBack() is true inside Tabs', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      let hardwareCb: (() => boolean) | undefined;
      jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, cb) => {
        hardwareCb = cb as () => boolean;
        return { remove: jest.fn() } as unknown as ReturnType<typeof BackHandler.addEventListener>;
      });

      canGoBack.mockReturnValue(true);
      (useNavigation as jest.Mock).mockReturnValue({
        getState: () => ({
          index: 0,
          routes: [{ name: 'meal', params: { date: TODAY, slot: 'breakfast' } }],
        }),
        getParent: () => undefined,
      });

      await render(wrap(<NutritionMealScreen />));
      await act(async () => {});

      await press('meal-back-button');
      expect(replace).toHaveBeenCalledWith(`/(app)/nutrition?view=diary&date=${TODAY}`);
      expect(back).not.toHaveBeenCalled();

      replace.mockClear();
      let handled = false;
      await act(async () => {
        handled = hardwareCb!();
      });
      expect(handled).toBe(true);
      expect(replace).toHaveBeenCalledWith(`/(app)/nutrition?view=diary&date=${TODAY}`);
      expect(back).not.toHaveBeenCalled();
    });
  });
});
