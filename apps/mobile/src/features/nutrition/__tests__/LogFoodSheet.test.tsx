import type { FoodCandidateResponse, NutritionDiaryEntryResponse } from '@elumia/api-client';
import { createNutritionDiaryEntry } from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { firstRouteParam, type MealSlot } from '@/features/nutrition/formatting';
import { LogFoodSheet } from '@/features/nutrition/LogFoodSheet';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return {
    ...actual,
    createNutritionDiaryEntry: jest.fn(),
  };
});

const createEntry = createNutritionDiaryEntry as jest.Mock;
const onClose = jest.fn();
const onLogged = jest.fn();

const CUSTOM_FOOD: FoodCandidateResponse = {
  source_type: 'custom',
  custom_food_id: 'food-oats',
  off_code: null,
  food_name: 'Rolled Oats',
  brand: 'Elumia Pantry',
  barcode: null,
  calories_kcal_100g: 380,
  protein_g_100g: 13.5,
  carbs_g_100g: 67.2,
  fat_g_100g: 6.5,
};

const OFF_FOOD: FoodCandidateResponse = {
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
};

const ENTRY_RESPONSE: NutritionDiaryEntryResponse = {
  id: 'entry-1',
  entry_date: '2026-12-25',
  meal_slot: 'lunch',
  source_type: 'custom',
  custom_food_id: 'food-oats',
  off_code: null,
  food_name: 'Rolled Oats',
  brand: 'Elumia Pantry',
  barcode: null,
  quantity_g: 100,
  calories_kcal_100g: 380,
  protein_g_100g: 13.5,
  carbs_g_100g: 67.2,
  fat_g_100g: 6.5,
  consumed: { calories_kcal: 380, protein_g: 13.5, carbs_g: 67.2, fat_g: 6.5 },
  created_at: '2026-12-25T12:00:00Z',
  updated_at: '2026-12-25T12:00:00Z',
};

const QUANTITY_ERROR = 'Enter a quantity between 0.1 and 5,000 g.';
const LOG_ERROR = 'Unable to log food entry. Check your connection and try again.';

function renderSheet({
  visible = true,
  food = CUSTOM_FOOD as FoodCandidateResponse | null,
  entryDate = '2026-12-25',
  initialSlot = 'lunch' as MealSlot,
} = {}) {
  return (
    <ThemeProvider>
      <LogFoodSheet
        visible={visible}
        food={food}
        entryDate={entryDate}
        initialSlot={initialSlot}
        onClose={onClose}
        onLogged={onLogged}
      />
    </ThemeProvider>
  );
}

const quantityInput = () => screen.getByTestId('log-food-quantity-input');
const submit = () => fireEvent.press(screen.getByTestId('log-food-submit-button'));
const cancel = () => fireEvent.press(screen.getByTestId('log-food-cancel-button'));
const requestClose = () => fireEvent(screen.getByTestId('log-food-modal'), 'requestClose');

const failure = (status: number, message: string, details: unknown = null) => ({
  error: { error: { code: 'failed', message, details } },
  response: { status },
});

describe('firstRouteParam', () => {
  it.each([
    ['string', 'breakfast', 'breakfast'],
    ['array', ['lunch', 'dinner'], 'lunch'],
    ['empty array', [], ''],
    ['undefined', undefined, ''],
  ])('handles %s input', (_label, input, expected) => {
    expect(firstRouteParam(input)).toBe(expected);
  });
});

describe('LogFoodSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    createEntry.mockResolvedValue({ data: ENTRY_RESPONSE });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders nothing when closed or without a food', async () => {
    const { rerender } = await render(renderSheet({ visible: false }));
    expect(screen.queryByTestId('log-food-modal')).toBeNull();

    await rerender(renderSheet({ visible: true, food: null }));
    expect(screen.queryByTestId('log-food-modal')).toBeNull();
  });

  it('displays food identity, plain source label, live scaled preview, and initial slot', async () => {
    await render(renderSheet({ food: CUSTOM_FOOD, initialSlot: 'lunch' }));

    expect(screen.getByTestId('log-food-name')).toHaveTextContent('Rolled Oats');
    expect(screen.getByText('Elumia Pantry')).toBeOnTheScreen();
    expect(screen.getByText('Custom · 2026-12-25')).toBeOnTheScreen();
    expect(quantityInput()).toHaveProp('value', '100');
    expect(screen.getByTestId('log-food-slot-lunch')).toBeChecked();

    expect(screen.getByTestId('log-food-preview-kcal')).toHaveTextContent('380');
    expect(screen.getByTestId('log-food-preview-protein')).toHaveTextContent('13.5g');
    expect(screen.getByTestId('log-food-preview-carbs')).toHaveTextContent('67.2g');
    expect(screen.getByTestId('log-food-preview-fat')).toHaveTextContent('6.5g');

    await fireEvent.changeText(quantityInput(), '125,5');
    expect(screen.getByTestId('log-food-preview-kcal')).toHaveTextContent('477');
    expect(screen.getByTestId('log-food-preview-protein')).toHaveTextContent('16.9g');
    expect(screen.getByTestId('log-food-preview-carbs')).toHaveTextContent('84.3g');
    expect(screen.getByTestId('log-food-preview-fat')).toHaveTextContent('8.2g');

    await fireEvent.changeText(quantityInput(), '0');
    expect(screen.getByTestId('log-food-preview-kcal')).toHaveTextContent('—');
    expect(screen.getByTestId('log-food-preview-protein')).toHaveTextContent('—');
  });

  it('shows the photo and the credit of an Open Food Facts food, and neither for a custom food', async () => {
    const photo = 'https://images.openfoodfacts.org/images/products/400/front.200.jpg';
    const hidden = { includeHiddenElements: true };
    const credit = 'Food photos and data: Open Food Facts, CC BY-SA.';
    const { rerender } = await render(renderSheet({ food: { ...OFF_FOOD, image_url: photo } }));

    expect(screen.getByTestId('log-food-thumb-image', hidden)).toHaveProp('source', { uri: photo });
    expect(screen.getByText(credit)).toBeOnTheScreen();

    await rerender(renderSheet({ food: CUSTOM_FOOD }));
    expect(screen.queryByTestId('log-food-thumb-image', hidden)).toBeNull();
    expect(screen.getByTestId('log-food-thumb-drawing', hidden)).toBeTruthy();
    expect(screen.queryByText(credit)).toBeNull();
  });

  it('submits custom food with comma decimal and updated meal slot', async () => {
    await render(renderSheet({ food: CUSTOM_FOOD, initialSlot: 'breakfast' }));

    await fireEvent.changeText(quantityInput(), '125,5');
    await fireEvent.press(screen.getByTestId('log-food-slot-dinner'));
    expect(screen.getByTestId('log-food-slot-dinner')).toBeChecked();

    await submit();

    expect(createEntry).toHaveBeenCalledTimes(1);
    expect(createEntry).toHaveBeenCalledWith({
      client: expect.anything(),
      body: {
        entry_date: '2026-12-25',
        meal_slot: 'dinner',
        item: {
          source_type: 'custom',
          custom_food_id: 'food-oats',
          quantity_g: 125.5,
        },
      },
    });
    expect(onLogged).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ['0.1', 0.1],
    ['0,1', 0.1],
    ['5000', 5000],
  ])('submits Open Food Facts snapshot at valid limit %s', async (raw, expectedGrams) => {
    await render(renderSheet({ food: OFF_FOOD, initialSlot: 'snacks' }));

    expect(screen.getByText('Open Food Facts · 2026-12-25')).toBeOnTheScreen();
    await fireEvent.changeText(quantityInput(), raw);
    await submit();

    expect(createEntry).toHaveBeenCalledWith({
      client: expect.anything(),
      body: {
        entry_date: '2026-12-25',
        meal_slot: 'snacks',
        item: {
          source_type: 'open_food_facts',
          off_code: '4006381333931',
          quantity_g: expectedGrams,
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
      },
    });
    expect(onLogged).toHaveBeenCalledTimes(1);
  });

  it.each(['0', '0.09', '5000.1', '5001', '', 'abc'])(
    'rejects invalid quantity "%s" without submitting',
    async (raw) => {
      await render(renderSheet());

      await fireEvent.changeText(quantityInput(), raw);
      await submit();

      expect(screen.getByTestId('log-food-quantity-input-error')).toHaveTextContent(QUANTITY_ERROR);
      expect(screen.queryByTestId('log-food-error')).toBeNull();
      expect(createEntry).not.toHaveBeenCalled();

      await fireEvent.changeText(quantityInput(), '100');
      expect(screen.queryByTestId('log-food-quantity-input-error')).toBeNull();
    },
  );

  it('maps server fieldErrors.quantity_g and displays general LoadError with retry', async () => {
    createEntry.mockResolvedValueOnce(
      failure(422, 'Validation failed.', [{ loc: ['body', 'quantity_g'], msg: 'Too large.' }]),
    );

    await render(renderSheet());
    await submit();

    expect(screen.getByTestId('log-food-quantity-input-error')).toHaveTextContent('Too large.');
    expect(screen.getByTestId('log-food-error')).toBeOnTheScreen();
    expect(screen.getByText('Validation failed.')).toBeOnTheScreen();
    expect(onLogged).not.toHaveBeenCalled();

    createEntry.mockResolvedValueOnce({ data: ENTRY_RESPONSE });
    await fireEvent.press(screen.getByTestId('log-food-error-retry'));
    expect(onLogged).toHaveBeenCalledTimes(1);
  });

  it('displays LoadError when submission throws', async () => {
    createEntry.mockRejectedValueOnce(new Error('Network request failed'));

    await render(renderSheet());
    await submit();

    expect(screen.getByTestId('log-food-error')).toBeOnTheScreen();
    expect(screen.getByText('Network request failed')).toBeOnTheScreen();
    expect(onLogged).not.toHaveBeenCalled();
  });

  it('returns silently on 401 without showing an error', async () => {
    createEntry.mockResolvedValueOnce(failure(401, 'Unauthorized'));

    await render(renderSheet());
    await submit();

    expect(screen.queryByTestId('log-food-error')).toBeNull();
    expect(screen.queryByTestId('log-food-quantity-input-error')).toBeNull();
    expect(screen.queryByText(LOG_ERROR)).toBeNull();
    expect(onLogged).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('locks duplicate submissions and blocks dismissal while submitting', async () => {
    let finish!: (result: unknown) => void;
    createEntry.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    await render(renderSheet());

    await submit();
    await submit();

    expect(createEntry).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('log-food-submit-button')).toBeBusy();
    expect(screen.getByTestId('log-food-cancel-button')).toBeDisabled();
    expect(quantityInput()).toBeDisabled();
    expect(screen.getByTestId('log-food-slot-breakfast')).toBeDisabled();

    await cancel();
    await requestClose();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await act(async () => {
      fireGestureHandler(getByGestureTestId('log-food-modal-drag'), [
        { state: State.BEGAN },
        { state: State.ACTIVE, translationY: 0, velocityY: 0 },
        { state: State.ACTIVE, translationY: 200, velocityY: 0 },
        { state: State.END, translationY: 200, velocityY: 0 },
      ]);
    });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      finish(failure(503, 'Service unavailable.'));
    });

    expect(screen.getByTestId('log-food-error')).toBeOnTheScreen();
    expect(screen.getByText('Service unavailable.')).toBeOnTheScreen();
    expect(screen.getByTestId('log-food-cancel-button')).toBeEnabled();
    await cancel();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('resets quantity, slot, and errors when reopened', async () => {
    createEntry.mockResolvedValueOnce(failure(503, 'Offline.'));
    const { rerender } = await render(renderSheet({ food: CUSTOM_FOOD, initialSlot: 'breakfast' }));

    await fireEvent.changeText(quantityInput(), '250');
    await fireEvent.press(screen.getByTestId('log-food-slot-dinner'));
    await submit();
    expect(screen.getByTestId('log-food-error')).toBeOnTheScreen();
    expect(screen.getByText('Offline.')).toBeOnTheScreen();

    await rerender(renderSheet({ visible: false, food: CUSTOM_FOOD, initialSlot: 'breakfast' }));
    await rerender(renderSheet({ visible: true, food: OFF_FOOD, initialSlot: 'lunch' }));

    expect(quantityInput()).toHaveProp('value', '100');
    expect(screen.getByTestId('log-food-slot-lunch')).toBeChecked();
    expect(screen.queryByTestId('log-food-error')).toBeNull();
    expect(screen.queryByTestId('log-food-quantity-input-error')).toBeNull();
  });
});
