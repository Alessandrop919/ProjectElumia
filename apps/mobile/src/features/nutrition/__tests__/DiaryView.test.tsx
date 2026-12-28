import type { NutritionDiaryDayResponse, NutritionDiaryEntryResponse } from '@elumia/api-client';
import {
  createNutritionDiaryEntry,
  deleteNutritionDiaryEntry,
  getNutritionDiaryDay,
  updateNutritionDiaryEntry,
} from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ReactNative from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DiaryView, type DiaryViewProps } from '@/features/nutrition/DiaryView';
import { stepIsoDate } from '@/features/nutrition/formatting';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { ICON_PATHS } from '@/ui/primitives/Icon';
import { ToastProvider } from '@/ui/primitives/Toast';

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
const setParams = jest.fn();

const TODAY = '2026-12-20';
const ZERO = { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
const TARGETS = {
  calories_kcal: 2000,
  protein_g: 150,
  carbs_g: 220,
  fat_g: 70,
  created_at: '2026-12-01T08:00:00Z',
  updated_at: '2026-12-01T08:00:00Z',
};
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
    targets: TARGETS,
    consumed: { calories_kcal: 1410, protein_g: 112, carbs_g: 148, fat_g: 44 },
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

/** Answers with the day that was asked for, today without a date. */
const serveDays = (overrides: Partial<NutritionDiaryDayResponse> = {}) =>
  getMock.mockImplementation(async ({ query }) => ({
    data: makeDay({ date: query?.date ?? TODAY, ...overrides }),
  }));

const requestedDates = () => getMock.mock.calls.map(([options]) => options.query?.date);

function view(props: DiaryViewProps = {}) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <ToastProvider>
          <DiaryView {...props} />
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

async function renderView(props: DiaryViewProps = {}) {
  const rendered = await render(view(props));
  await act(async () => {});
  return rendered;
}

const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await act(async () => {});
};
const textOf = (testID: string) => screen.getByTestId(testID).props.children;

describe('DiaryView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    (useRouter as jest.Mock).mockReturnValue({ push, setParams });
    serveDays();
    deleteMock.mockResolvedValue({ response: { ok: true, status: 204 } });
    createMock.mockResolvedValue({ data: ENTRY });
    updateMock.mockResolvedValue({ data: ENTRY });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows a skeleton before the first day arrives', async () => {
    getMock.mockReturnValue(new Promise(() => {}));
    await renderView();

    expect(screen.getByTestId('diary-loading')).toBeTruthy();
    expect(textOf('diary-date-label')).toBe('—');
    expect(screen.getByTestId('diary-prev-date-button')).toBeDisabled();
    expect(screen.queryByTestId('diary-slots')).toBeNull();
  });

  it('shows the planet, the calories left, the macros, and the four meals', async () => {
    await renderView();

    expect(textOf('diary-date-label')).toBe('Today, 20 Dec');
    expect(screen.queryByTestId('diary-jump-today-button')).toBeNull();
    expect(textOf('diary-intake-kcal')).toBe('590');
    expect(textOf('diary-intake-caption')).toBe('kcal left');
    expect(textOf('diary-intake-detail')).toBe('1,410 of 2,000 eaten');
    expect(screen.getByTestId('diary-intake-protein')).toHaveProp(
      'accessibilityLabel',
      'Protein, 112 of 150 grams',
    );
    expect(screen.queryByTestId('diary-configure-targets-button')).toBeNull();

    for (const slot of ['breakfast', 'lunch', 'dinner', 'snacks']) {
      expect(screen.getByTestId(`diary-slot-${slot}-add-food`)).toBeTruthy();
      expect(screen.getByTestId(`diary-slot-${slot}-apply-meal`)).toBeTruthy();
    }
    expect(textOf('diary-slot-breakfast-subtotal')).toBe('118 kcal');
    expect(textOf('diary-entry-entry-1-source')).toBe('Open Food Facts');
    expect(textOf('diary-entry-entry-1-quantity')).toBe('200g');
    expect(textOf('diary-entry-entry-1-macros')).toBe('P 20.4g · C 7.2g · F 0.8g');
    expect(screen.getByTestId('diary-slot-breakfast-save-meal')).toBeTruthy();
    expect(screen.queryByTestId('diary-slot-lunch-save-meal')).toBeNull();
    expect(screen.getByTestId('diary-slot-lunch-empty')).toBeTruthy();
  });

  it('shows the food photo on an entry, or a drawing without one', async () => {
    const photo = 'https://images.openfoodfacts.org/yogurt.jpg';
    const hidden = { includeHiddenElements: true };
    serveDays({
      slots: [
        {
          meal_slot: 'breakfast',
          entries: [
            { ...ENTRY, id: 'entry-photo', image_url: photo },
            { ...ENTRY, id: 'entry-none', image_url: null },
          ],
          subtotal: { calories_kcal: 236, protein_g: 40.8, carbs_g: 14.4, fat_g: 1.6 },
        },
        { meal_slot: 'lunch', entries: [], subtotal: ZERO },
        { meal_slot: 'dinner', entries: [], subtotal: ZERO },
        { meal_slot: 'snacks', entries: [], subtotal: ZERO },
      ],
    });
    await renderView();

    expect(screen.getByTestId('diary-entry-entry-photo-thumb-image', hidden)).toHaveProp('source', {
      uri: photo,
    });
    expect(screen.getByTestId('diary-entry-entry-none-thumb-drawing', hidden)).toBeTruthy();
  });

  it('draws the food icon on Save as meal without changing its name', async () => {
    await renderView();

    const save = screen.getByRole('button', { name: 'Save as meal from breakfast' });
    expect(save.queryAll((node) => node.props.d === ICON_PATHS.food)).not.toHaveLength(0);
  });

  it('makes a chosen macro the main number, and back', async () => {
    await renderView();

    await press('diary-intake-protein');
    expect(textOf('diary-intake-kcal')).toBe('38');
    expect(textOf('diary-intake-caption')).toBe('g protein left');

    await press('diary-intake-protein');
    expect(textOf('diary-intake-caption')).toBe('kcal left');
  });

  it.each([
    [1999, '1', 'kcal left'],
    [2000, '0', 'kcal left'],
    [2001, '1', 'kcal over'],
  ])('reads %d of 2,000 kcal as %s %s', async (eaten, number, caption) => {
    serveDays({ consumed: { ...ZERO, calories_kcal: eaten } });
    await renderView();

    expect(textOf('diary-intake-kcal')).toBe(number);
    expect(textOf('diary-intake-caption')).toBe(caption);
  });

  it('keeps the planet dark and offers Set targets without targets', async () => {
    serveDays({ targets_configured: false, targets: null });
    await renderView();

    expect(textOf('diary-intake-kcal')).toBe('1,410');
    expect(textOf('diary-intake-caption')).toBe('kcal eaten');
    expect(screen.queryByTestId('day-planet-lit')).toBeNull();
    expect(screen.getByLabelText('Protein, 112 grams eaten')).toBeTruthy();

    await press('diary-configure-targets-button');
    expect(push).toHaveBeenCalledWith('/(app)/nutrition/targets');
  });

  it('opens food search, capture, and apply for the slot on screen', async () => {
    await renderView();

    await press('diary-slot-lunch-add-food');
    expect(push).toHaveBeenLastCalledWith(`/(app)/nutrition/lookup?date=${TODAY}&slot=lunch`);
    await press('diary-slot-breakfast-save-meal');
    expect(push).toHaveBeenLastCalledWith(
      `/(app)/nutrition/saved-meals/new?from_date=${TODAY}&from_slot=breakfast`,
    );
    await press('diary-slot-dinner-apply-meal');
    expect(setParams).toHaveBeenCalledWith({
      view: 'meals',
      apply_date: TODAY,
      apply_slot: 'dinner',
    });
  });

  it('hands Apply meal to the parent when it asks for it', async () => {
    const onApplyMeal = jest.fn();
    await renderView({ onApplyMeal });

    await press('diary-slot-snacks-apply-meal');
    expect(onApplyMeal).toHaveBeenCalledWith(TODAY, 'snacks');
    expect(setParams).not.toHaveBeenCalled();
  });

  it('steps by day, across a year, and jumps to today', async () => {
    const onDateChange = jest.fn();
    await renderView({ onDateChange });

    await press('diary-prev-date-button');
    expect(textOf('diary-date-label')).toBe('19 Dec');
    expect(onDateChange).toHaveBeenLastCalledWith('2026-12-19');

    await press('diary-jump-today-button');
    expect(textOf('diary-date-label')).toBe('Today, 20 Dec');
    expect(requestedDates().at(-1)).toBe(TODAY);

    await press('diary-next-date-button');
    expect(textOf('diary-date-label')).toBe('21 Dec');
    expect(stepIsoDate('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('adds the year to a date outside the current one', async () => {
    await renderView({ initialDate: '2027-01-01' });

    expect(textOf('diary-date-label')).toBe('1 Jan 2027');
  });

  it.each(['2026-12-31', '2026-02-28', '2028-02-29', '2026-01-01'])(
    'loads the valid initial date %s',
    async (initialDate) => {
      await renderView({ initialDate });
      expect(requestedDates()).toEqual([initialDate]);
    },
  );

  it.each(['2026-12-32', '2026-12-00', '2026-13-01', '2026-00-01', '2027-02-29'])(
    'ignores the invalid initial date %s',
    async (initialDate) => {
      await renderView({ initialDate });
      expect(requestedDates()).toEqual([undefined]);
    },
  );

  it('follows initialDate when it changes, back to today included', async () => {
    const rendered = await renderView();
    await press('diary-prev-date-button');

    await rendered.rerender(view({ initialDate: '2026-12-10' }));
    await act(async () => {});
    expect(textOf('diary-date-label')).toBe('10 Dec');

    await rendered.rerender(view());
    await act(async () => {});
    expect(textOf('diary-date-label')).toBe('Today, 20 Dec');
  });

  it('keeps the newer day when an older answer arrives late', async () => {
    let resolveLate: (value: unknown) => void = () => {};
    await renderView();
    getMock.mockImplementationOnce(() => new Promise((resolve) => (resolveLate = resolve)));

    await press('diary-prev-date-button');
    await press('diary-prev-date-button');
    expect(textOf('diary-date-label')).toBe('18 Dec');

    await act(async () => resolveLate({ data: makeDay({ date: '2026-12-19' }) }));
    expect(textOf('diary-date-label')).toBe('18 Dec');
  });

  it('retries a failed first load', async () => {
    getMock.mockResolvedValueOnce({
      error: { error: { code: 'unavailable', message: 'Diary offline.', details: null } },
      response: { status: 503 },
    });
    await renderView();
    expect(screen.getByText('Diary offline.')).toBeTruthy();
    expect(screen.queryByTestId('diary-loading')).toBeNull();

    await press('diary-error-retry');
    expect(screen.queryByTestId('diary-error')).toBeNull();
    expect(textOf('diary-date-label')).toBe('Today, 20 Dec');
  });

  it('keeps the day when a focus reload fails, and stays silent on 401', async () => {
    await renderView();
    const refocus = async () => {
      const effect = jest.mocked(useFocusEffect).mock.calls.at(-1)![0];
      await act(async () => {
        effect();
      });
    };

    getMock.mockResolvedValueOnce({ error: {}, response: { status: 401 } });
    await refocus();
    expect(getMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('diary-error')).toBeNull();

    getMock.mockRejectedValueOnce(new Error('offline'));
    await refocus();
    expect(screen.getByTestId('diary-error')).toBeTruthy();
    expect(screen.getByTestId('diary-entry-entry-1')).toBeTruthy();
  });

  it('reloads the day when reloadKey changes, and not before', async () => {
    const rendered = await renderView({ reloadKey: 0 });
    expect(getMock).toHaveBeenCalledTimes(1);

    await rendered.rerender(view({ reloadKey: 1 }));
    await act(async () => {});
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('reloads after a saved edit', async () => {
    await renderView();
    await press('diary-entry-entry-1');
    await press('edit-entry-save-button');

    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('edit-diary-entry-modal')).toBeNull();
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('reloads after a delete, and Undo reloads the date on screen by then', async () => {
    await renderView();
    await press('diary-entry-entry-1');
    await press('edit-entry-delete-button');
    expect(screen.queryByTestId('edit-diary-entry-modal')).toBeNull();
    expect(getMock).toHaveBeenCalledTimes(2);

    await press('diary-prev-date-button');
    getMock.mockClear();
    await press('toast-action');

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(requestedDates()).toEqual(['2026-12-19']);
    expect(textOf('diary-date-label')).toBe('19 Dec');
  });

  it('hands both columns to the render prop', async () => {
    await renderView({
      children: ({ main, side }) => (
        <>
          <ReactNative.View testID="left">{main}</ReactNative.View>
          <ReactNative.View testID="right">{side}</ReactNative.View>
        </>
      ),
    });

    expect(screen.getByTestId('left')).toContainElement(screen.getByTestId('diary-intake'));
    expect(screen.getByTestId('right')).toContainElement(screen.getByTestId('diary-slot-lunch'));
  });
});
