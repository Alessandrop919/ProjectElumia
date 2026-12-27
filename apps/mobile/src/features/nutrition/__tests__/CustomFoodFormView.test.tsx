import type { CustomFoodResponse } from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import {
  CUSTOM_FOODS_ROUTE,
  CustomFoodFormView,
  type CustomFoodFormInitialValues,
  firstRouteParam,
  navigateBackToFoods,
} from '@/features/nutrition/CustomFoodFormView';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

const SAVE_ERROR = 'Unable to save custom food. Check your connection and try again.';

const FOOD: CustomFoodResponse = {
  id: 'food-1',
  name: 'Greek Yogurt',
  brand: 'Fage',
  barcode: '4006381333931',
  calories_kcal_100g: 73,
  protein_g_100g: 9.7,
  carbs_g_100g: 3.6,
  fat_g_100g: 2,
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
};

const onSubmit = jest.fn();
const onCancel = jest.fn();
const onSuccess = jest.fn();

async function renderForm(initialValues?: CustomFoodFormInitialValues) {
  await render(
    <ThemeProvider>
      <CustomFoodFormView
        initialValues={initialValues}
        submitLabel="Save Food"
        saveErrorFallback={SAVE_ERROR}
        onSubmit={onSubmit}
        onCancel={onCancel}
        onSuccess={onSuccess}
      />
    </ThemeProvider>,
  );
}

const input = (id: string) => screen.getByTestId(`custom-food-${id}-input`);
const fieldError = (id: string) => screen.queryByTestId(`custom-food-${id}-input-error`);
const type = (id: string, text: string) => fireEvent.changeText(input(id), text);
const save = () => fireEvent.press(screen.getByTestId('custom-food-save-button'));

const FIELDS = ['name', 'brand', 'barcode', 'calories', 'protein', 'carbs', 'fat'];

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  onSubmit.mockResolvedValue({ data: FOOD });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('CustomFoodFormView', () => {
  it('starts empty on create', async () => {
    await renderForm();

    for (const id of FIELDS) {
      expect(input(id)).toHaveProp('value', '');
    }
  });

  it('prefills on edit and submits the unchanged values', async () => {
    await renderForm(FOOD);

    expect(input('name')).toHaveProp('value', 'Greek Yogurt');
    expect(input('protein')).toHaveProp('value', '9.7');
    await save();

    const { id: _id, created_at: _c, updated_at: _u, ...body } = FOOD;
    expect(onSubmit).toHaveBeenCalledWith(body);
    expect(onSuccess).toHaveBeenCalledWith(FOOD);
  });

  it.each([
    ['name', '', 'name'],
    ['name', '   ', 'name'],
    ['name', 'a'.repeat(121), 'name'],
    ['name', 'a\u0007b', 'name'],
    ['brand', 'b'.repeat(81), 'brand'],
    ['brand', 'a\u007fb', 'brand'],
    ['barcode', '1'.repeat(7), 'barcode'],
    ['barcode', '1'.repeat(9), 'barcode'],
    ['barcode', '1'.repeat(11), 'barcode'],
    ['barcode', '1'.repeat(15), 'barcode'],
    ['barcode', '1234567a', 'barcode'],
    ['calories', '', 'calories'],
    ['calories', '-0.01', 'calories'],
    ['calories', '1200.01', 'calories'],
    ['calories', 'abc', 'calories'],
    ['protein', '', 'protein'],
    ['protein', '-0,01', 'protein'],
    ['protein', '100,01', 'protein'],
    ['carbs', '', 'carbs'],
    ['carbs', '-0.01', 'carbs'],
    ['carbs', '100.01', 'carbs'],
    ['fat', '', 'fat'],
    ['fat', '-0.01', 'fat'],
    ['fat', '100.01', 'fat'],
  ])('rejects %s "%s" with only that field in error', async (id, raw, invalid) => {
    await renderForm(FOOD);

    await type(id, raw);
    await save();

    expect(FIELDS.filter((field) => fieldError(field))).toEqual([invalid]);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ['name', 'a', { name: 'a' }],
    ['name', 'a'.repeat(120), { name: 'a'.repeat(120) }],
    ['name', '  Oats  ', { name: 'Oats' }],
    ['brand', 'b', { brand: 'b' }],
    ['brand', 'b'.repeat(80), { brand: 'b'.repeat(80) }],
    ['brand', '   ', { brand: null }],
    ['barcode', '  ', { barcode: null }],
    ['barcode', '1'.repeat(8), { barcode: '1'.repeat(8) }],
    ['barcode', '1'.repeat(12), { barcode: '1'.repeat(12) }],
    ['barcode', '1'.repeat(13), { barcode: '1'.repeat(13) }],
    ['barcode', '1'.repeat(14), { barcode: '1'.repeat(14) }],
    ['calories', '0', { calories_kcal_100g: 0 }],
    ['calories', '1200', { calories_kcal_100g: 1200 }],
    ['calories', '365,5', { calories_kcal_100g: 365.5 }],
    ['protein', '0', { protein_g_100g: 0 }],
    ['protein', '100', { protein_g_100g: 100 }],
    ['protein', '31.25', { protein_g_100g: 31.25 }],
    ['carbs', '0', { carbs_g_100g: 0 }],
    ['carbs', '100', { carbs_g_100g: 100 }],
    ['carbs', '28,4', { carbs_g_100g: 28.4 }],
    ['fat', '0', { fat_g_100g: 0 }],
    ['fat', '100', { fat_g_100g: 100 }],
    ['fat', '11,75', { fat_g_100g: 11.75 }],
  ])('accepts %s "%s"', async (id, raw, expected) => {
    await renderForm(FOOD);

    await type(id, raw);
    await save();

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining(expected));
  });

  it('clears a field error once that field changes', async () => {
    await renderForm(FOOD);
    await type('name', '');
    await save();
    expect(fieldError('name')).not.toBeNull();

    await type('name', 'Oats');

    expect(fieldError('name')).toBeNull();
  });

  it('shows server field errors and keeps the input, then retries', async () => {
    onSubmit.mockResolvedValueOnce({
      error: {
        error: {
          code: 'conflict',
          message: 'Barcode already used.',
          details: [{ loc: ['body', 'barcode'], msg: 'Duplicate barcode.' }],
        },
      },
      response: { status: 409 },
    });
    await renderForm(FOOD);
    await save();

    expect(fieldError('barcode')).toHaveTextContent('Duplicate barcode.');
    expect(screen.getByTestId('custom-food-save-error')).toHaveTextContent(
      /Barcode already used\./,
    );
    expect(input('barcode')).toHaveProp('value', FOOD.barcode);
    expect(onSuccess).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('custom-food-save-error-retry'));

    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSuccess).toHaveBeenCalledWith(FOOD);
    expect(screen.queryByTestId('custom-food-save-error')).toBeNull();
  });

  it('shows the thrown error message', async () => {
    onSubmit.mockRejectedValueOnce(new Error('Network down'));
    await renderForm(FOOD);
    await save();

    expect(screen.getByTestId('custom-food-save-error')).toHaveTextContent(/Network down/);
  });

  it('stays silent on 401', async () => {
    onSubmit.mockResolvedValueOnce({ error: {}, response: { status: 401 } });
    await renderForm(FOOD);
    await save();

    expect(screen.queryByTestId('custom-food-save-error')).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('submits once and locks the form while saving', async () => {
    let resolve: (value: unknown) => void = () => {};
    onSubmit.mockReturnValueOnce(new Promise((done) => (resolve = done)));
    await renderForm(FOOD);

    await save();
    await save();
    await fireEvent.press(screen.getByTestId('custom-food-cancel-button'));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(input('name')).toHaveProp('editable', false);

    await act(async () => resolve({ data: FOOD }));
    expect(input('name')).toHaveProp('editable', true);
  });

  it('cancels', async () => {
    await renderForm();
    await fireEvent.press(screen.getByTestId('custom-food-cancel-button'));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('route helpers', () => {
  it('re-exports firstRouteParam', () => {
    expect(firstRouteParam(['a', 'b'])).toBe('a');
  });

  it.each([
    ['goes back with history', () => true, 1, 0],
    ['replaces without history', () => false, 0, 1],
    ['replaces without canGoBack', undefined, 0, 1],
  ])('%s', (_label, canGoBack, backs, replaces) => {
    const router = { back: jest.fn(), replace: jest.fn(), canGoBack };

    navigateBackToFoods(router);

    expect(router.back).toHaveBeenCalledTimes(backs);
    expect(router.replace).toHaveBeenCalledTimes(replaces);
    if (replaces) {
      expect(router.replace).toHaveBeenCalledWith(CUSTOM_FOODS_ROUTE);
    }
  });
});
