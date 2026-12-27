import type {
  NutritionDiaryDayResponse,
  NutritionDiaryEntryResponse,
  SavedMealSummaryResponse,
} from '@elumia/api-client';
import { applySavedMeal, deleteNutritionDiaryEntry } from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApplySavedMealSheet } from '@/features/nutrition/ApplySavedMealSheet';
import { MEAL_SLOTS, type MealSlot } from '@/features/nutrition/formatting';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { ToastProvider } from '@/ui/primitives/Toast';
import { MIN_TOUCH_TARGET } from '@/ui/tokens';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return {
    ...actual,
    applySavedMeal: jest.fn(),
    deleteNutritionDiaryEntry: jest.fn(),
  };
});

const INITIAL_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const applyMealMock = applySavedMeal as jest.Mock;
const deleteEntryMock = deleteNutritionDiaryEntry as jest.Mock;
const onClose = jest.fn();
const onApplied = jest.fn();
const onUndone = jest.fn();

const SAVED_MEAL: SavedMealSummaryResponse = {
  id: 'meal-1',
  name: 'Morning Oats Bowl',
  item_count: 2,
  totals: {
    calories_kcal: 540,
    protein_g: 36.5,
    carbs_g: 68.2,
    fat_g: 13.4,
  },
  created_at: '2026-12-20T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
};

const SINGLE_ITEM_MEAL: SavedMealSummaryResponse = {
  id: 'meal-2',
  name: 'Espresso Shake',
  item_count: 1,
  totals: {
    calories_kcal: 185,
    protein_g: 24,
    carbs_g: 8,
    fat_g: 4.5,
  },
  created_at: '2026-12-20T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
};

const EMPTY_MEAL: SavedMealSummaryResponse = {
  id: 'meal-0',
  name: 'Empty Meal',
  item_count: 0,
  totals: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  created_at: '2026-12-20T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
};

function makeDiaryEntry(id: string, mealSlot: MealSlot, date = '2026-12-25'): NutritionDiaryEntryResponse {
  return {
    id,
    entry_date: date,
    meal_slot: mealSlot,
    source_type: 'custom',
    custom_food_id: 'food-1',
    off_code: null,
    food_name: `Food ${id}`,
    brand: null,
    barcode: null,
    quantity_g: 100,
    calories_kcal_100g: 270,
    protein_g_100g: 18,
    carbs_g_100g: 34,
    fat_g_100g: 6.7,
    consumed: { calories_kcal: 270, protein_g: 18, carbs_g: 34, fat_g: 6.7 },
    created_at: '2026-12-25T08:00:00Z',
    updated_at: '2026-12-25T08:00:00Z',
  };
}

function makeDiaryDay(
  date: string,
  targetSlot: MealSlot,
  entries: NutritionDiaryEntryResponse[],
): NutritionDiaryDayResponse {
  return {
    date,
    today_date: '2026-12-25',
    timezone: 'UTC',
    targets_configured: false,
    targets: null,
    consumed: { calories_kcal: 540, protein_g: 36.5, carbs_g: 68.2, fat_g: 13.4 },
    slots: MEAL_SLOTS.map(({ id }) => ({
      meal_slot: id,
      entries: id === targetSlot ? entries : [],
      subtotal: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
    })),
  };
}

const INVALID_DATE_ERROR = 'Enter a valid date in YYYY-MM-DD format.';
const APPLY_ERROR = 'Unable to apply saved meal. Check your connection and try again.';

function renderSheet({
  visible = true,
  meal = SAVED_MEAL as SavedMealSummaryResponse | null,
  defaultDate = '2026-12-25',
  defaultSlot = 'breakfast' as MealSlot,
} = {}) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>
        <ToastProvider>
          <ApplySavedMealSheet
            visible={visible}
            meal={meal}
            defaultDate={defaultDate}
            defaultSlot={defaultSlot}
            onClose={onClose}
            onApplied={onApplied}
            onUndone={onUndone}
          />
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const dateInput = () => screen.getByTestId('apply-meal-date-input');
const prevButton = () => screen.getByTestId('apply-meal-prev-date-button');
const nextButton = () => screen.getByTestId('apply-meal-next-date-button');
const submit = () => fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));
const cancel = () => fireEvent.press(screen.getByTestId('apply-meal-cancel-button'));
const requestClose = () => fireEvent(screen.getByTestId('apply-saved-meal-modal'), 'requestClose');

const failure = (status: number, message: string, details: unknown = null) => ({
  error: { error: { code: 'failed', message, details } },
  response: { status, ok: false },
});

describe('ApplySavedMealSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    applyMealMock.mockResolvedValue({
      data: makeDiaryDay('2026-12-25', 'breakfast', [
        makeDiaryEntry('entry-1', 'breakfast'),
        makeDiaryEntry('entry-2', 'breakfast'),
      ]),
    });
    deleteEntryMock.mockResolvedValue({
      data: undefined,
      response: { ok: true, status: 204 },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders nothing when closed or without a meal', async () => {
    const { rerender } = await render(renderSheet({ visible: false }));
    expect(screen.queryByTestId('apply-saved-meal-modal')).toBeNull();

    await rerender(renderSheet({ visible: true, meal: null }));
    expect(screen.queryByTestId('apply-saved-meal-modal')).toBeNull();
  });

  it('displays meal name, totals, item count, default date/slot, and accessible 44x44 controls', async () => {
    await render(
      renderSheet({ meal: SINGLE_ITEM_MEAL, defaultDate: '2026-12-18', defaultSlot: 'dinner' }),
    );

    expect(screen.getByTestId('apply-meal-name')).toHaveTextContent('Espresso Shake');
    expect(screen.getByTestId('apply-meal-macros')).toHaveTextContent(
      '185 kcal · P 24g · C 8g · F 4.5g',
    );
    expect(screen.getByTestId('apply-meal-item-count')).toHaveTextContent(
      '1 item · Copies independent entry into your diary.',
    );
    expect(dateInput()).toHaveProp('value', '2026-12-18');
    expect(screen.getByTestId('apply-meal-slot-dinner')).toBeChecked();

    expect(screen.getByRole('button', { name: 'Previous day' })).toBe(prevButton());
    expect(screen.getByRole('button', { name: 'Next day' })).toBe(nextButton());
    expect(prevButton()).toHaveStyle({ height: MIN_TOUCH_TARGET, width: MIN_TOUCH_TARGET });
    expect(nextButton()).toHaveStyle({ height: MIN_TOUCH_TARGET, width: MIN_TOUCH_TARGET });
  });

  it.each([
    ['2026-01-01', 'prev', '2025-12-31'],
    ['2025-12-31', 'next', '2026-01-01'],
    ['2026-03-01', 'prev', '2026-02-28'],
    ['2024-02-28', 'next', '2024-02-29'],
    ['2024-02-29', 'next', '2024-03-01'],
  ] as const)(
    'steps %s via %s day button to %s',
    async (startDate, direction, expectedDate) => {
      await render(renderSheet({ defaultDate: startDate }));

      await fireEvent.press(direction === 'prev' ? prevButton() : nextButton());
      expect(dateInput()).toHaveProp('value', expectedDate);
    },
  );

  it('falls back to defaultDate when stepping from an invalid typed date and clears errors', async () => {
    await render(renderSheet({ defaultDate: '2026-12-25' }));

    await fireEvent.changeText(dateInput(), 'not-a-date');
    await submit();
    expect(screen.getByTestId('apply-meal-date-input-error')).toHaveTextContent(INVALID_DATE_ERROR);

    await fireEvent.press(nextButton());
    expect(dateInput()).toHaveProp('value', '2026-12-26');
    expect(screen.queryByTestId('apply-meal-date-input-error')).toBeNull();
  });

  it.each(['', '2026-02-29', '2026-13-01', '2026-00-10', '2026-1-5', 'not-a-date'])(
    'rejects invalid ISO date "%s" without submitting',
    async (invalidDate) => {
      await render(renderSheet());

      await fireEvent.changeText(dateInput(), invalidDate);
      await submit();

      expect(screen.getByTestId('apply-meal-date-input-error')).toHaveTextContent(INVALID_DATE_ERROR);
      expect(screen.queryByTestId('apply-meal-error')).toBeNull();
      expect(applyMealMock).not.toHaveBeenCalled();

      await fireEvent.changeText(dateInput(), '2026-12-25');
      expect(screen.queryByTestId('apply-meal-date-input-error')).toBeNull();
    },
  );

  it('submits trimmed date and selected slot, invokes onApplied, and shows Toast with Undo', async () => {
    await render(renderSheet({ defaultDate: '2026-12-25', defaultSlot: 'breakfast' }));

    await fireEvent.changeText(dateInput(), ' 2026-12-25 ');
    await fireEvent.press(screen.getByTestId('apply-meal-slot-lunch'));
    applyMealMock.mockResolvedValueOnce({
      data: makeDiaryDay('2026-12-25', 'lunch', [
        makeDiaryEntry('entry-1', 'lunch'),
        makeDiaryEntry('entry-2', 'lunch'),
      ]),
    });

    await submit();

    expect(applyMealMock).toHaveBeenCalledTimes(1);
    expect(applyMealMock).toHaveBeenCalledWith({
      client: expect.anything(),
      path: { meal_id: 'meal-1' },
      body: {
        entry_date: '2026-12-25',
        meal_slot: 'lunch',
      },
    });
    expect(onApplied).toHaveBeenCalledWith('2026-12-25');
    expect(onClose).not.toHaveBeenCalled();

    expect(screen.getByTestId('toast')).toBeOnTheScreen();
    expect(screen.getByText('Morning Oats Bowl added to lunch')).toBeOnTheScreen();
    expect(screen.getByTestId('toast-action')).toHaveTextContent('Undo');
  });

  it('deletes only the newly created entry IDs when Undo is pressed and calls onUndone', async () => {
    applyMealMock.mockResolvedValueOnce({
      data: makeDiaryDay('2026-12-25', 'breakfast', [
        makeDiaryEntry('existing-entry', 'breakfast'),
        makeDiaryEntry('new-entry-1', 'breakfast'),
        makeDiaryEntry('new-entry-2', 'breakfast'),
      ]),
    });

    await render(renderSheet({ meal: SAVED_MEAL, defaultDate: '2026-12-25', defaultSlot: 'breakfast' }));
    await submit();

    await fireEvent.press(screen.getByTestId('toast-action'));

    await waitFor(() => {
      expect(deleteEntryMock).toHaveBeenCalledTimes(2);
    });
    expect(deleteEntryMock).toHaveBeenNthCalledWith(1, {
      client: expect.anything(),
      path: { entry_id: 'new-entry-1' },
    });
    expect(deleteEntryMock).toHaveBeenNthCalledWith(2, {
      client: expect.anything(),
      path: { entry_id: 'new-entry-2' },
    });
    expect(onUndone).toHaveBeenCalledWith('2026-12-25');
    expect(screen.getByText('Removed Morning Oats Bowl from breakfast')).toBeOnTheScreen();
  });

  it('handles partial failure during Undo without unhandled rejections', async () => {
    deleteEntryMock
      .mockResolvedValueOnce({ data: undefined, response: { ok: true, status: 204 } })
      .mockRejectedValueOnce(new Error('Network offline'));

    await render(renderSheet({ meal: SAVED_MEAL }));
    await submit();

    await fireEvent.press(screen.getByTestId('toast-action'));

    await waitFor(() => {
      expect(
        screen.getByText('Some meal entries could not be removed. Check your diary and try again.'),
      ).toBeOnTheScreen();
    });
    expect(onUndone).toHaveBeenCalledWith('2026-12-25');
  });

  it('handles full failure during Undo without unhandled rejections', async () => {
    deleteEntryMock
      .mockResolvedValueOnce(failure(500, 'Server error'))
      .mockResolvedValueOnce(failure(503, 'Service unavailable'));

    await render(renderSheet({ meal: SAVED_MEAL }));
    await submit();

    await fireEvent.press(screen.getByTestId('toast-action'));

    await waitFor(() => {
      expect(
        screen.getByText('Unable to undo meal entries. Check your connection and try again.'),
      ).toBeOnTheScreen();
    });
    expect(onUndone).not.toHaveBeenCalled();
  });

  it('ignores 401 silently during Undo without showing an error toast', async () => {
    deleteEntryMock
      .mockResolvedValueOnce({ data: undefined, response: { ok: true, status: 204 } })
      .mockResolvedValueOnce(failure(401, 'Unauthorized'));

    await render(renderSheet({ meal: SAVED_MEAL }));
    await submit();

    await fireEvent.press(screen.getByTestId('toast-action'));

    await waitFor(() => {
      expect(deleteEntryMock).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByTestId('toast')).toBeNull();
    expect(onUndone).not.toHaveBeenCalled();
  });

  it('omits Undo action when 0 created entry IDs are returned', async () => {
    applyMealMock.mockResolvedValueOnce({
      data: makeDiaryDay('2026-12-25', 'breakfast', []),
    });

    await render(renderSheet({ meal: EMPTY_MEAL }));
    await submit();

    expect(onApplied).toHaveBeenCalledWith('2026-12-25');
    expect(screen.getByText('Empty Meal added to breakfast')).toBeOnTheScreen();
    expect(screen.queryByTestId('toast-action')).toBeNull();
    expect(deleteEntryMock).not.toHaveBeenCalled();
  });

  it('maps server fieldErrors.entry_date and displays general LoadError with retry', async () => {
    applyMealMock.mockResolvedValueOnce(
      failure(422, 'Validation failed.', [{ loc: ['body', 'entry_date'], msg: 'Invalid date.' }]),
    );

    await render(renderSheet());
    await submit();

    expect(screen.getByTestId('apply-meal-date-input-error')).toHaveTextContent('Invalid date.');
    expect(screen.getByTestId('apply-meal-error')).toBeOnTheScreen();
    expect(screen.getByText('Validation failed.')).toBeOnTheScreen();
    expect(onApplied).not.toHaveBeenCalled();

    applyMealMock.mockResolvedValueOnce({
      data: makeDiaryDay('2026-12-25', 'breakfast', [
        makeDiaryEntry('entry-1', 'breakfast'),
        makeDiaryEntry('entry-2', 'breakfast'),
      ]),
    });
    await fireEvent.press(screen.getByTestId('apply-meal-error-retry'));
    expect(onApplied).toHaveBeenCalledWith('2026-12-25');
  });

  it('displays LoadError when submission throws', async () => {
    applyMealMock.mockRejectedValueOnce(new Error('Network request failed'));

    await render(renderSheet());
    await submit();

    expect(screen.getByTestId('apply-meal-error')).toBeOnTheScreen();
    expect(screen.getByText('Network request failed')).toBeOnTheScreen();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it('returns silently on 401 without showing an error or toast', async () => {
    applyMealMock.mockResolvedValueOnce(failure(401, 'Unauthorized'));

    await render(renderSheet());
    await submit();

    expect(screen.queryByTestId('apply-meal-error')).toBeNull();
    expect(screen.queryByTestId('apply-meal-date-input-error')).toBeNull();
    expect(screen.queryByText(APPLY_ERROR)).toBeNull();
    expect(screen.queryByTestId('toast')).toBeNull();
    expect(onApplied).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('locks duplicate submissions and blocks dismissal while submitting', async () => {
    let finish!: (result: unknown) => void;
    applyMealMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    await render(renderSheet());

    await submit();
    await submit();

    expect(applyMealMock).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('apply-meal-confirm-button')).toBeBusy();
    expect(screen.getByTestId('apply-meal-cancel-button')).toBeDisabled();
    expect(dateInput()).toBeDisabled();
    expect(prevButton()).toBeDisabled();
    expect(nextButton()).toBeDisabled();
    expect(screen.getByTestId('apply-meal-slot-breakfast')).toBeDisabled();

    await cancel();
    await requestClose();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await act(async () => {
      fireGestureHandler(getByGestureTestId('apply-saved-meal-modal-drag'), [
        { state: State.BEGAN },
        { state: State.ACTIVE, translationY: 0, velocityY: 0 },
        { state: State.ACTIVE, translationY: 200, velocityY: 0 },
        { state: State.END, translationY: 200, velocityY: 0 },
      ]);
    });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      finish(failure(409, 'Maximum of 100 diary entries per day reached.'));
    });

    expect(screen.getByTestId('apply-meal-error')).toBeOnTheScreen();
    expect(screen.getByText('Maximum of 100 diary entries per day reached.')).toBeOnTheScreen();
    expect(screen.getByTestId('apply-meal-cancel-button')).toBeEnabled();
    await cancel();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('resets date, slot, and errors when reopened', async () => {
    applyMealMock.mockResolvedValueOnce(failure(503, 'Offline.'));
    const { rerender } = await render(
      renderSheet({ meal: SAVED_MEAL, defaultDate: '2026-12-25', defaultSlot: 'breakfast' }),
    );

    await fireEvent.changeText(dateInput(), '2026-12-26');
    await fireEvent.press(screen.getByTestId('apply-meal-slot-dinner'));
    await submit();
    expect(screen.getByTestId('apply-meal-error')).toBeOnTheScreen();
    expect(screen.getByText('Offline.')).toBeOnTheScreen();

    await rerender(
      renderSheet({
        visible: false,
        meal: SAVED_MEAL,
        defaultDate: '2026-12-25',
        defaultSlot: 'breakfast',
      }),
    );
    await rerender(
      renderSheet({
        visible: true,
        meal: SINGLE_ITEM_MEAL,
        defaultDate: '2026-12-28',
        defaultSlot: 'snacks',
      }),
    );

    expect(dateInput()).toHaveProp('value', '2026-12-28');
    expect(screen.getByTestId('apply-meal-slot-snacks')).toBeChecked();
    expect(screen.queryByTestId('apply-meal-error')).toBeNull();
    expect(screen.queryByTestId('apply-meal-date-input-error')).toBeNull();
  });
});
