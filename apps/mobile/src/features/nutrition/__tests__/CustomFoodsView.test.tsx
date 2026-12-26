import type { CustomFoodResponse } from '@elumia/api-client';
import { deleteCustomFood, listCustomFoods } from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ReactNative from 'react-native';

import { CustomFoodsView } from '@/features/nutrition/CustomFoodsView';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return { ...actual, deleteCustomFood: jest.fn(), listCustomFoods: jest.fn() };
});

const listMock = listCustomFoods as jest.Mock;
const deleteMock = deleteCustomFood as jest.Mock;
const push = jest.fn();

const YOGURT: CustomFoodResponse = {
  id: 'food-1',
  name: 'Greek yogurt',
  brand: 'Elumia',
  barcode: '12345678',
  calories_kcal_100g: 59,
  protein_g_100g: 10.3,
  carbs_g_100g: 3.6,
  fat_g_100g: 0.4,
  created_at: '2026-12-20T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
};
const OATS: CustomFoodResponse = {
  ...YOGURT,
  id: 'food-2',
  name: 'Rolled oats',
  brand: null,
  barcode: null,
};

const page = (items: CustomFoodResponse[], hasMore = false, total = items.length) => ({
  data: { items, total, limit: 100, offset: 0, has_more: hasMore },
});

async function renderView() {
  await render(
    <ThemeProvider>
      <CustomFoodsView />
    </ThemeProvider>,
  );
  await act(async () => {});
}

const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await act(async () => {});
};
const type = (text: string) =>
  fireEvent.changeText(screen.getByTestId('custom-foods-search-input'), text);
const submit = async () => {
  await fireEvent(screen.getByTestId('custom-foods-search-input'), 'submitEditing');
  await act(async () => {});
};
const advance = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const lastQuery = () => listMock.mock.calls[listMock.mock.calls.length - 1][0].query;

/** Captures the latest focus effect so a test can focus the screen again. */
function controlFocus() {
  let focus: () => void = () => {};
  (useFocusEffect as jest.Mock).mockImplementation((effect: () => void) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(() => {
      focus = effect;
      effect();
    }, [effect]);
  });
  return () => act(async () => focus());
}

describe('CustomFoodsView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    (useRouter as jest.Mock).mockReturnValue({ push });
    listMock.mockResolvedValue(page([YOGURT, OATS]));
    deleteMock.mockResolvedValue({ response: { ok: true, status: 204 } });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('shows a skeleton before the list arrives', async () => {
    listMock.mockReturnValue(new Promise(() => {}));
    await renderView();

    expect(screen.getByTestId('custom-foods-loading')).toBeTruthy();
    expect(screen.queryByTestId('custom-foods-empty')).toBeNull();
  });

  it('lists the foods and navigates to create and edit', async () => {
    await renderView();

    expect(lastQuery()).toEqual({ search: undefined, limit: 100, offset: 0 });
    expect(screen.getByTestId('custom-food-macros-food-1').props.children).toBe(
      '59 kcal · P 10.3g · C 3.6g · F 0.4g / 100g',
    );
    expect(screen.getByText('Elumia · 12345678')).toBeTruthy();
    expect(screen.getByTestId('custom-foods-count').props.children).toBe('2 foods');
    expect(screen.queryByTestId('custom-foods-load-more-button')).toBeNull();

    await press('custom-foods-new-button');
    expect(push).toHaveBeenLastCalledWith('/(app)/nutrition/custom-foods/new');
    await press('custom-food-edit-food-2');
    expect(push).toHaveBeenLastCalledWith('/(app)/nutrition/custom-foods/food-2');
  });

  it('searches 200ms after the last keystroke, not before', async () => {
    jest.useFakeTimers();
    await renderView();

    await type('oat');
    await advance(199);
    expect(listMock).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(listMock).toHaveBeenCalledTimes(2);
    expect(lastQuery()).toEqual({ search: 'oat', limit: 100, offset: 0 });
    await advance(1);
    expect(listMock).toHaveBeenCalledTimes(2);
  });

  it('restarts the delay on each keystroke', async () => {
    jest.useFakeTimers();
    await renderView();

    await type('o');
    await advance(199);
    await type('oa');
    await advance(199);
    expect(listMock).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(lastQuery().search).toBe('oa');
    expect(listMock).toHaveBeenCalledTimes(2);
  });

  it('searches at once on submit, trimmed, and reloads an unchanged search', async () => {
    await renderView();

    await type('  oat ');
    await submit();
    expect(lastQuery().search).toBe('oat');
    expect(listMock).toHaveBeenCalledTimes(2);

    await submit();
    expect(listMock).toHaveBeenCalledTimes(3);
  });

  it('tells an empty list from an empty search', async () => {
    listMock.mockResolvedValue(page([]));
    await renderView();

    expect(screen.getByText('No custom foods yet')).toBeTruthy();
    expect(
      screen.getByTestId('custom-foods-empty-figure', { includeHiddenElements: true }),
    ).toBeTruthy();
    await press('custom-foods-empty-new-button');
    expect(push).toHaveBeenCalledWith('/(app)/nutrition/custom-foods/new');

    await type('zzz');
    await submit();
    expect(screen.getByText('No matching custom foods')).toBeTruthy();
  });

  it('appends the next page from the loaded offset', async () => {
    listMock.mockResolvedValueOnce(page([YOGURT], true, 2));
    listMock.mockResolvedValueOnce(page([OATS], false, 2));
    await renderView();

    await press('custom-foods-load-more-button');

    expect(lastQuery()).toEqual({ search: undefined, limit: 100, offset: 1 });
    expect(screen.getByTestId('custom-food-card-food-1')).toBeTruthy();
    expect(screen.getByTestId('custom-food-card-food-2')).toBeTruthy();
    expect(screen.queryByTestId('custom-foods-load-more-button')).toBeNull();
  });

  it('offers no next page while the list answers another search', async () => {
    listMock.mockResolvedValueOnce(page([YOGURT], true, 2));
    await renderView();
    listMock.mockReturnValueOnce(new Promise(() => {}));

    await type('oat');
    await submit();

    expect(screen.getByTestId('custom-food-card-food-1')).toBeTruthy();
    expect(screen.queryByTestId('custom-foods-load-more-button')).toBeNull();
  });

  it('retries a failed first load', async () => {
    listMock.mockRejectedValueOnce(new Error('Network offline'));
    await renderView();

    expect(screen.getByText('Network offline')).toBeTruthy();
    expect(screen.queryByTestId('custom-foods-loading')).toBeNull();

    await press('custom-foods-load-error-retry');
    expect(screen.queryByTestId('custom-foods-load-error')).toBeNull();
    expect(screen.getByTestId('custom-food-card-food-1')).toBeTruthy();
  });

  it('reloads on focus, keeps the list on failure, and stays silent on 401', async () => {
    const refocus = controlFocus();
    await renderView();

    listMock.mockResolvedValueOnce(page([OATS]));
    await refocus();
    expect(screen.queryByTestId('custom-food-card-food-1')).toBeNull();

    listMock.mockResolvedValueOnce({ error: {}, response: { status: 401 } });
    await refocus();
    expect(screen.queryByTestId('custom-foods-load-error')).toBeNull();

    listMock.mockResolvedValueOnce({ error: {}, response: { status: 503 } });
    await refocus();
    expect(screen.getByTestId('custom-foods-load-error')).toBeTruthy();
    expect(screen.getByTestId('custom-food-card-food-2')).toBeTruthy();
  });

  it('keeps the newer list when an older answer arrives late', async () => {
    const refocus = controlFocus();
    await renderView();
    let resolveLate: (value: unknown) => void = () => {};
    listMock.mockImplementationOnce(() => new Promise((resolve) => (resolveLate = resolve)));
    await refocus();
    listMock.mockResolvedValueOnce(page([OATS]));
    await refocus();

    await act(async () => resolveLate(page([YOGURT])));
    expect(screen.getByTestId('custom-food-card-food-2')).toBeTruthy();
    expect(screen.queryByTestId('custom-food-card-food-1')).toBeNull();
  });

  it('deletes only after the dialog is confirmed', async () => {
    await renderView();

    await press('custom-food-delete-food-1');
    expect(screen.getByText('Delete "Greek yogurt"?')).toBeTruthy();
    await press('custom-food-delete-cancel');
    expect(deleteMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('custom-food-delete-confirm')).toBeNull();

    await press('custom-food-delete-food-1');
    await press('custom-food-delete-confirm');

    expect(deleteMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: { food_id: 'food-1' } }),
    );
    expect(screen.queryByTestId('custom-food-card-food-1')).toBeNull();
    expect(screen.getByTestId('custom-foods-count').props.children).toBe('1 food');
  });

  it('keeps the food on a failed delete, and asks again on retry', async () => {
    deleteMock.mockResolvedValueOnce({ error: {}, response: { ok: false, status: 503 } });
    await renderView();

    await press('custom-food-delete-food-1');
    await press('custom-food-delete-confirm');
    expect(
      screen.getByText(
        '"Greek yogurt": Unable to delete custom food. Check your connection and try again.',
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('custom-food-card-food-1')).toBeTruthy();

    await press('custom-foods-delete-error-retry');
    expect(screen.getByText('Delete "Greek yogurt"?')).toBeTruthy();
    expect(deleteMock).toHaveBeenCalledTimes(1);

    await press('custom-food-delete-confirm');
    expect(deleteMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('custom-foods-delete-error')).toBeNull();
    expect(screen.queryByTestId('custom-food-card-food-1')).toBeNull();
  });

  it('removes a food that a delete no longer finds', async () => {
    deleteMock.mockResolvedValueOnce({ error: {}, response: { ok: false, status: 404 } });
    await renderView();

    await press('custom-food-delete-food-1');
    await press('custom-food-delete-confirm');

    expect(screen.queryByTestId('custom-foods-delete-error')).toBeNull();
    expect(screen.queryByTestId('custom-food-card-food-1')).toBeNull();
  });

  it('locks every row while a delete is pending', async () => {
    deleteMock.mockReturnValue(new Promise(() => {}));
    await renderView();

    await press('custom-food-delete-food-1');
    await press('custom-food-delete-confirm');

    expect(screen.getByTestId('custom-food-edit-food-2')).toBeDisabled();
    expect(screen.getByTestId('custom-food-delete-food-2')).toBeDisabled();
    await press('custom-food-delete-food-2');
    expect(screen.queryByTestId('custom-food-delete-confirm')).toBeNull();
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });

  it('shows no empty state while more pages remain', async () => {
    listMock.mockResolvedValueOnce(page([YOGURT], true, 2));
    await renderView();

    await press('custom-food-delete-food-1');
    await press('custom-food-delete-confirm');
    expect(screen.queryByTestId('custom-foods-empty')).toBeNull();

    listMock.mockResolvedValueOnce(page([OATS]));
    await press('custom-foods-load-more-button');
    expect(lastQuery().offset).toBe(0);
    expect(screen.getByTestId('custom-food-card-food-2')).toBeTruthy();
  });

  it('shows no error when a delete answers 401', async () => {
    deleteMock.mockResolvedValueOnce({ error: {}, response: { ok: false, status: 401 } });
    await renderView();

    await press('custom-food-delete-food-1');
    await press('custom-food-delete-confirm');

    expect(screen.queryByTestId('custom-foods-delete-error')).toBeNull();
    expect(screen.getByTestId('custom-food-card-food-1')).toBeTruthy();
  });
});
