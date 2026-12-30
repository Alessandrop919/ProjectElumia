import type { NutritionDiaryDayResponse, SavedMealSummaryResponse } from '@elumia/api-client';
import { applySavedMeal, deleteNutritionDiaryEntry, listSavedMeals } from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ReactNative from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SavedMealsView, type SavedMealsViewProps } from '@/features/nutrition/SavedMealsView';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { EmptyFigure } from '@/ui/figures/EmptyFigure';
import { ICON_PATHS } from '@/ui/primitives/Icon';
import { ToastProvider } from '@/ui/primitives/Toast';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return {
    ...actual,
    applySavedMeal: jest.fn(),
    deleteNutritionDiaryEntry: jest.fn(),
    listSavedMeals: jest.fn(),
  };
});

const listMock = listSavedMeals as jest.Mock;
const applyMock = applySavedMeal as jest.Mock;
const deleteMock = deleteNutritionDiaryEntry as jest.Mock;
const push = jest.fn();
const setParams = jest.fn();

const MEAL: SavedMealSummaryResponse = {
  id: 'meal-1',
  name: 'Morning oats',
  item_count: 2,
  totals: { calories_kcal: 540, protein_g: 36.5, carbs_g: 68.2, fat_g: 13.4 },
  created_at: '2026-12-20T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
};
const SHAKE: SavedMealSummaryResponse = { ...MEAL, id: 'meal-2', name: 'Shake', item_count: 1 };

const appliedDay = {
  slots: [{ meal_slot: 'dinner', entries: [{ id: 'new-1' }, { id: 'new-2' }] }],
} as unknown as NutritionDiaryDayResponse;

function view(props: SavedMealsViewProps = {}) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <ToastProvider>
          <SavedMealsView {...props} />
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

async function renderView(props: SavedMealsViewProps = {}) {
  const rendered = await render(view(props));
  await act(async () => {});
  return rendered;
}

const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await act(async () => {});
};
const textOf = (testID: string) => screen.getByTestId(testID).props.children;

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

describe('SavedMealsView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    (useRouter as jest.Mock).mockReturnValue({ push, setParams });
    listMock.mockResolvedValue({ data: [MEAL, SHAKE] });
    applyMock.mockResolvedValue({ data: appliedDay });
    deleteMock.mockResolvedValue({ response: { ok: true, status: 204 } });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows a skeleton before the list arrives', async () => {
    listMock.mockReturnValue(new Promise(() => {}));
    await renderView();

    expect(screen.getByTestId('saved-meals-loading')).toBeTruthy();
    expect(screen.queryByTestId('saved-meals-empty')).toBeNull();
  });

  it('lists the meals with counts and macros, and navigates', async () => {
    await renderView();

    expect(textOf('saved-meal-name-meal-1')).toBe('Morning oats');
    expect(textOf('saved-meal-count-meal-1')).toBe('2 items');
    expect(textOf('saved-meal-count-meal-2')).toBe('1 item');
    expect(textOf('saved-meal-macros-meal-1')).toBe('540 kcal · P 36.5g · C 68.2g · F 13.4g');
    expect(screen.getByLabelText('Apply Morning oats')).toBeTruthy();
    expect(screen.queryByTestId('saved-meals-apply-target-banner')).toBeNull();

    await press('saved-meals-new-button');
    expect(push).toHaveBeenLastCalledWith('/(app)/nutrition/saved-meals/new');
    await press('saved-meal-open-meal-1');
    expect(push).toHaveBeenLastCalledWith('/(app)/nutrition/saved-meals/meal-1');
    await press('saved-meal-edit-meal-2');
    expect(push).toHaveBeenLastCalledWith('/(app)/nutrition/saved-meals/meal-2');
  });

  it('shows the empty state with its create action', async () => {
    listMock.mockResolvedValue({ data: [] });
    await renderView();

    expect(screen.getByTestId('saved-meals-empty')).toBeTruthy();
    const figure = screen.getByTestId('saved-meals-empty-figure', { includeHiddenElements: true });
    const pathsOf = (node: typeof figure) =>
      node.queryAll((child) => typeof child.props.d === 'string').map((child) => child.props.d);
    const drawn = pathsOf(figure);
    await press('saved-meals-empty-new-button');
    expect(push).toHaveBeenCalledWith('/(app)/nutrition/saved-meals/new');

    await render(
      <ThemeProvider>
        <EmptyFigure testID="reference" kind="meals" />
      </ThemeProvider>,
    );
    expect(drawn).toEqual(
      pathsOf(screen.getByTestId('reference', { includeHiddenElements: true })),
    );
  });

  it('shows Edit as a named icon button without the word', async () => {
    await renderView();

    const edit = screen.getByRole('button', { name: 'Edit Morning oats' });
    expect(edit.queryAll((node) => node.props.d === ICON_PATHS.edit)).not.toHaveLength(0);
    expect(screen.queryByText('Edit')).toBeNull();
  });

  it('retries a failed first load', async () => {
    listMock.mockRejectedValueOnce(new Error('Network offline'));
    await renderView();

    expect(screen.getByText('Network offline')).toBeTruthy();
    expect(screen.queryByTestId('saved-meals-loading')).toBeNull();

    await press('saved-meals-load-error-retry');
    expect(screen.queryByTestId('saved-meals-load-error')).toBeNull();
    expect(screen.getByTestId('saved-meal-card-meal-1')).toBeTruthy();
  });

  it('reloads on focus, keeps the list on failure, and stays silent on 401', async () => {
    const refocus = controlFocus();
    await renderView();

    listMock.mockResolvedValueOnce({ data: [SHAKE] });
    await refocus();
    expect(screen.queryByTestId('saved-meal-card-meal-1')).toBeNull();

    listMock.mockResolvedValueOnce({ error: {}, response: { status: 401 } });
    await refocus();
    expect(screen.queryByTestId('saved-meals-load-error')).toBeNull();

    listMock.mockResolvedValueOnce({ error: {}, response: { status: 503 } });
    await refocus();
    expect(screen.getByTestId('saved-meals-load-error')).toBeTruthy();
    expect(screen.getByTestId('saved-meal-card-meal-2')).toBeTruthy();
  });

  it('keeps the newer list when an older answer arrives late', async () => {
    const refocus = controlFocus();
    await renderView();
    let resolveLate: (value: unknown) => void = () => {};
    listMock.mockImplementationOnce(() => new Promise((resolve) => (resolveLate = resolve)));
    await refocus();
    listMock.mockResolvedValueOnce({ data: [SHAKE] });
    await refocus();

    await act(async () => resolveLate({ data: [MEAL] }));
    expect(screen.getByTestId('saved-meal-card-meal-2')).toBeTruthy();
    expect(screen.queryByTestId('saved-meal-card-meal-1')).toBeNull();
  });

  it.each(['2026-12-31', '2026-12-01', '2026-01-01', '2026-02-28', '2028-02-29'])(
    'targets the valid apply date %s',
    async (applyDate) => {
      await renderView({ activeDate: '2026-12-10', applyDate, applySlot: 'dinner' });
      expect(textOf('saved-meals-apply-target-text')).toBe(`Target slot: Dinner · ${applyDate}`);
    },
  );

  it.each(['2026-12-32', '2026-12-00', '2026-13-01', '2026-00-01', '2027-02-29'])(
    'falls back to the active date for the invalid apply date %s',
    async (applyDate) => {
      await renderView({ activeDate: '2026-12-10', applyDate, applySlot: 'dinner' });
      expect(textOf('saved-meals-apply-target-text')).toBe('Target slot: Dinner · 2026-12-10');
    },
  );

  it('ignores an invalid apply slot, and shows no banner without a valid target', async () => {
    const rendered = await renderView({
      applyDate: '2026-12-31',
      applySlot: 'brunch' as never,
    });
    expect(textOf('saved-meals-apply-target-text')).toBe('Target slot: Diary · 2026-12-31');

    await rendered.rerender(view({ applySlot: 'brunch' as never }));
    expect(screen.queryByTestId('saved-meals-apply-target-banner')).toBeNull();
  });

  it('clears the target through the route, or through the parent', async () => {
    const rendered = await renderView({ applySlot: 'lunch' });
    await press('saved-meals-clear-target-button');
    expect(setParams).toHaveBeenCalledWith({ apply_date: undefined, apply_slot: undefined });

    setParams.mockClear();
    const onClearApplyTarget = jest.fn();
    await rendered.rerender(view({ applySlot: 'lunch', onClearApplyTarget }));
    await press('saved-meals-clear-target-button');
    expect(onClearApplyTarget).toHaveBeenCalledTimes(1);
    expect(setParams).not.toHaveBeenCalled();
  });

  it('applies to the target, opens that diary day, and reports the Undo', async () => {
    const onUndone = jest.fn();
    await renderView({ applyDate: '2026-12-18', applySlot: 'dinner', onUndone });

    await press('saved-meal-apply-meal-1');
    await press('apply-meal-confirm-button');

    expect(applyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: { meal_id: 'meal-1' },
        body: { entry_date: '2026-12-18', meal_slot: 'dinner' },
      }),
    );
    expect(setParams).toHaveBeenCalledWith({
      view: 'diary',
      date: '2026-12-18',
      apply_date: undefined,
      apply_slot: undefined,
    });
    expect(screen.queryByTestId('apply-saved-meal-modal')).toBeNull();

    await fireEvent.press(screen.getByText('Undo'));
    await act(async () => {});
    expect(deleteMock).toHaveBeenCalledTimes(2);
    expect(onUndone).toHaveBeenCalledWith('2026-12-18');
  });

  it('defaults to the active date and breakfast, and hands the apply to the parent', async () => {
    const onApplied = jest.fn();
    await renderView({ activeDate: '2026-12-18', onApplied });

    await press('saved-meal-apply-meal-1');
    await press('apply-meal-confirm-button');

    expect(applyMock).toHaveBeenCalledWith(
      expect.objectContaining({ body: { entry_date: '2026-12-18', meal_slot: 'breakfast' } }),
    );
    expect(onApplied).toHaveBeenCalledWith('2026-12-18');
    expect(setParams).not.toHaveBeenCalled();
  });
});
