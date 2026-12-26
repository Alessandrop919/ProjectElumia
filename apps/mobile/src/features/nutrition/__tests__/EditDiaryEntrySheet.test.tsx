import type { NutritionDiaryEntryResponse } from '@elumia/api-client';
import {
  createNutritionDiaryEntry,
  deleteNutritionDiaryEntry,
  updateNutritionDiaryEntry,
} from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { EditDiaryEntrySheet } from '@/features/nutrition/EditDiaryEntrySheet';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { ToastProvider } from '@/ui/primitives/Toast';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return {
    ...actual,
    createNutritionDiaryEntry: jest.fn(),
    deleteNutritionDiaryEntry: jest.fn(),
    updateNutritionDiaryEntry: jest.fn(),
  };
});

const createMock = createNutritionDiaryEntry as jest.Mock;
const deleteMock = deleteNutritionDiaryEntry as jest.Mock;
const updateMock = updateNutritionDiaryEntry as jest.Mock;
const onClose = jest.fn();
const onSaved = jest.fn();
const onDeleted = jest.fn();
const onRestored = jest.fn();

const QUANTITY_ERROR = 'Enter a quantity between 0.1 and 5,000 g.';
const RESTORE_ERROR = 'Unable to restore Greek yogurt. Check your diary and add it again.';

const OFF_ENTRY: NutritionDiaryEntryResponse = {
  id: 'entry-1',
  entry_date: '2026-12-20',
  meal_slot: 'breakfast',
  source_type: 'open_food_facts',
  custom_food_id: null,
  off_code: '4006381333931',
  food_name: 'Greek yogurt',
  brand: 'Fage',
  barcode: '4006381333931',
  quantity_g: 150,
  calories_kcal_100g: 60,
  protein_g_100g: 10,
  carbs_g_100g: 4,
  fat_g_100g: 0.4,
  consumed: { calories_kcal: 90, protein_g: 15, carbs_g: 6, fat_g: 0.6 },
  created_at: '2026-12-20T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
};

const CUSTOM_ENTRY: NutritionDiaryEntryResponse = {
  ...OFF_ENTRY,
  source_type: 'custom',
  custom_food_id: 'food-1',
  off_code: null,
  barcode: null,
};

function renderSheet({
  visible = true,
  entry = OFF_ENTRY as NutritionDiaryEntryResponse | null,
  mounted = true,
} = {}) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <ToastProvider>
          {mounted ? (
            <EditDiaryEntrySheet
              visible={visible}
              entry={entry}
              onClose={onClose}
              onSaved={onSaved}
              onDeleted={onDeleted}
              onRestored={onRestored}
            />
          ) : null}
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const input = () => screen.getByTestId('edit-entry-quantity-input');
const save = () => fireEvent.press(screen.getByTestId('edit-entry-save-button'));
const remove = () => fireEvent.press(screen.getByTestId('edit-entry-delete-button'));
const undo = () => fireEvent.press(screen.getByTestId('toast-action'));

const failure = (status: number, message: string, details: unknown = null) => ({
  error: { error: { code: 'failed', message, details } },
  response: { status, ok: false },
});

describe('EditDiaryEntrySheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    updateMock.mockResolvedValue({ data: OFF_ENTRY });
    deleteMock.mockResolvedValue({ response: { ok: true, status: 204 } });
    createMock.mockResolvedValue({ data: { ...OFF_ENTRY, id: 'entry-2' } });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the entry and scales the preview with a comma quantity', async () => {
    await render(renderSheet());

    expect(screen.getByTestId('edit-entry-food-name')).toHaveTextContent('Greek yogurt');
    expect(screen.getByText('Fage')).toBeOnTheScreen();
    expect(input()).toHaveProp('value', '150');
    expect(screen.getByTestId('edit-entry-slot-breakfast')).toBeChecked();

    await fireEvent.changeText(input(), '123,0');
    expect(screen.getByTestId('edit-entry-preview-kcal')).toHaveTextContent('74');
    expect(screen.getByTestId('edit-entry-preview-protein')).toHaveTextContent('12.3g');
    expect(screen.getByTestId('edit-entry-preview-carbs')).toHaveTextContent('4.9g');
    expect(screen.getByTestId('edit-entry-preview-fat')).toHaveTextContent('0.5g');
  });

  it.each([
    ['0.1', 0.1],
    ['5000', 5000],
  ])('saves the limit quantity %s with the chosen slot', async (typed, expected) => {
    await render(renderSheet());

    await fireEvent.changeText(input(), typed);
    await fireEvent.press(screen.getByTestId('edit-entry-slot-lunch'));
    await save();

    expect(updateMock).toHaveBeenCalledWith({
      client: expect.anything(),
      path: { entry_id: 'entry-1' },
      body: { quantity_g: expected, meal_slot: 'lunch' },
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it.each(['0.09', '5000.01', '', 'abc'])('rejects the quantity "%s"', async (typed) => {
    await render(renderSheet());

    await fireEvent.changeText(input(), typed);
    await save();

    expect(screen.getByTestId('edit-entry-quantity-input-error')).toHaveTextContent(QUANTITY_ERROR);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('maps a server quantity error and retries the save', async () => {
    updateMock.mockResolvedValueOnce(
      failure(422, 'Validation failed.', [{ loc: ['body', 'quantity_g'], msg: 'Too large.' }]),
    );
    await render(renderSheet());

    await save();
    expect(screen.getByTestId('edit-entry-quantity-input-error')).toHaveTextContent('Too large.');
    expect(screen.getByText('Validation failed.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('edit-entry-error-retry'));
    expect(updateMock).toHaveBeenCalledTimes(2);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('blocks concurrent save, delete, and cancel while busy', async () => {
    let finish!: (result: unknown) => void;
    updateMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await render(renderSheet());

    await save();
    await save();
    await remove();
    await fireEvent.press(screen.getByTestId('edit-entry-cancel-button'));
    await fireEvent(screen.getByTestId('edit-diary-entry-modal'), 'requestClose');

    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(deleteMock).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => finish({ data: OFF_ENTRY }));
  });

  it('stays silent on 401 for save and delete', async () => {
    updateMock.mockResolvedValueOnce(failure(401, 'Unauthorized'));
    deleteMock.mockResolvedValueOnce(failure(401, 'Unauthorized'));
    await render(renderSheet());

    await save();
    await remove();

    expect(screen.queryByTestId('edit-entry-error')).toBeNull();
    expect(screen.queryByTestId('toast')).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('keeps the sheet open on a delete failure and retries the delete', async () => {
    deleteMock.mockRejectedValueOnce(new Error('Network request failed'));
    await render(renderSheet());

    await remove();
    expect(screen.getByText('Network request failed')).toBeOnTheScreen();
    expect(onDeleted).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('edit-entry-error-retry'));
    expect(deleteMock).toHaveBeenCalledTimes(2);
    expect(updateMock).not.toHaveBeenCalled();
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it('offers no Undo when the delete returns an error response', async () => {
    deleteMock.mockResolvedValueOnce(failure(500, 'Boom.'));
    await render(renderSheet());

    await remove();

    expect(screen.getByText('Boom.')).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it('deletes, then Undo restores the saved snapshot after the sheet unmounts', async () => {
    const { rerender } = await render(renderSheet());

    // Unsaved edits are not part of the snapshot.
    await fireEvent.changeText(input(), '999');
    await fireEvent.press(screen.getByTestId('edit-entry-slot-dinner'));
    await remove();

    expect(deleteMock).toHaveBeenCalledWith({
      client: expect.anything(),
      path: { entry_id: 'entry-1' },
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Greek yogurt removed from breakfast')).toBeOnTheScreen();

    await rerender(renderSheet({ mounted: false }));
    await undo();

    expect(createMock).toHaveBeenCalledWith({
      client: expect.anything(),
      body: {
        entry_date: '2026-12-20',
        meal_slot: 'breakfast',
        item: {
          source_type: 'open_food_facts',
          off_code: '4006381333931',
          quantity_g: 150,
          snapshot: {
            food_name: 'Greek yogurt',
            brand: 'Fage',
            barcode: '4006381333931',
            calories_kcal_100g: 60,
            protein_g_100g: 10,
            carbs_g_100g: 4,
            fat_g_100g: 0.4,
          },
        },
      },
    });
    expect(onRestored).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Greek yogurt restored')).toBeOnTheScreen();
  });

  it('restores a custom entry by its custom food', async () => {
    await render(renderSheet({ entry: CUSTOM_ENTRY }));

    await remove();
    await undo();

    expect(createMock.mock.calls[0][0].body.item).toEqual({
      source_type: 'custom',
      custom_food_id: 'food-1',
      quantity_g: 150,
    });
  });

  it('offers no Undo for a custom entry whose food was deleted', async () => {
    await render(renderSheet({ entry: { ...CUSTOM_ENTRY, custom_food_id: null } }));

    await remove();

    expect(
      screen.getByText('Greek yogurt removed from breakfast. It cannot be restored.'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('toast-action')).toBeNull();
  });

  it.each([
    ['an error response', () => Promise.resolve(failure(409, 'Day is full.'))],
    ['a network error', () => Promise.reject(new Error('offline'))],
  ])('reports a failed Undo after %s', async (_name, outcome) => {
    createMock.mockImplementationOnce(outcome);
    await render(renderSheet());

    await remove();
    await undo();

    expect(screen.getByText(RESTORE_ERROR)).toBeOnTheScreen();
    expect(onRestored).toHaveBeenCalledTimes(1);
  });

  it('stays silent on 401 during Undo', async () => {
    createMock.mockResolvedValueOnce(failure(401, 'Unauthorized'));
    await render(renderSheet());

    await remove();
    await undo();

    expect(screen.queryByTestId('toast')).toBeNull();
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('resets the fields and errors when reopened', async () => {
    const { rerender } = await render(renderSheet());

    await fireEvent.changeText(input(), '0');
    await save();
    await rerender(renderSheet({ visible: false }));
    await rerender(renderSheet());

    expect(input()).toHaveProp('value', '150');
    expect(screen.queryByTestId('edit-entry-quantity-input-error')).toBeNull();
  });
});
