import type { NutritionDiaryDayResponse, NutritionDiaryEntryResponse } from '@elumia/api-client';
import { getNutritionDiaryDay } from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ReactNative from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DiaryView, type DiaryViewProps } from '@/features/nutrition/DiaryView';
import { stepIsoDate } from '@/features/nutrition/formatting';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { MealFigure } from '@/ui/figures/MealFigure';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return {
    ...actual,
    getNutritionDiaryDay: jest.fn(),
  };
});

const getMock = getNutritionDiaryDay as jest.Mock;
const push = jest.fn();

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
        <DiaryView {...props} />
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
    (useRouter as jest.Mock).mockReturnValue({ push });
    serveDays();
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

  it('shows the planet, the calories left, the macros, and one summary row per meal', async () => {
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
      expect(screen.getByTestId(`diary-slot-${slot}-open`)).toBeTruthy();
      expect(screen.getByTestId(`diary-slot-${slot}-add-food`)).toBeTruthy();
    }
    expect(textOf('diary-slot-breakfast-subtotal')).toBe('118 kcal');
    expect(textOf('diary-slot-lunch-subtotal')).toBe('0 kcal');

    expect(screen.queryByTestId('diary-entry-entry-1')).toBeNull();
    expect(screen.queryByText('Greek yogurt')).toBeNull();
    expect(screen.queryByText('Apply meal')).toBeNull();
    expect(screen.queryByText('Save as meal')).toBeNull();
  });

  it('shows up to 3 food photos and +N overflow across 0, 1, 3, and 4 foods', async () => {
    const photoA = 'https://images.openfoodfacts.org/a.jpg';
    const photoB = 'https://images.openfoodfacts.org/b.jpg';
    const photoC = 'https://images.openfoodfacts.org/c.jpg';
    const hidden = { includeHiddenElements: true };
    const makeItem = (id: string, image_url: string | null): NutritionDiaryEntryResponse => ({
      ...ENTRY,
      id,
      image_url,
    });

    serveDays({
      slots: [
        {
          meal_slot: 'breakfast',
          entries: [makeItem('b1', photoA)],
          subtotal: { calories_kcal: 118, protein_g: 20.4, carbs_g: 7.2, fat_g: 0.8 },
        },
        {
          meal_slot: 'lunch',
          entries: [],
          subtotal: ZERO,
        },
        {
          meal_slot: 'dinner',
          entries: [makeItem('d1', photoA), makeItem('d2', null), makeItem('d3', photoB)],
          subtotal: { calories_kcal: 354, protein_g: 61.2, carbs_g: 21.6, fat_g: 2.4 },
        },
        {
          meal_slot: 'snacks',
          entries: [
            makeItem('s1', photoA),
            makeItem('s2', photoB),
            makeItem('s3', photoC),
            makeItem('s4', null),
          ],
          subtotal: { calories_kcal: 472, protein_g: 81.6, carbs_g: 28.8, fat_g: 3.2 },
        },
      ],
    });
    await renderView();

    // 0 foods: no photos, no overflow.
    expect(screen.queryByTestId('diary-slot-lunch-photos')).toBeNull();
    expect(screen.queryByTestId('diary-slot-lunch-photo-0', hidden)).toBeNull();
    expect(screen.queryByTestId('diary-slot-lunch-photos-overflow')).toBeNull();

    // 1 food: 1 photo, no overflow.
    expect(screen.getByTestId('diary-slot-breakfast-photo-0-image', hidden)).toHaveProp('source', {
      uri: photoA,
    });
    expect(screen.queryByTestId('diary-slot-breakfast-photo-1', hidden)).toBeNull();
    expect(screen.queryByTestId('diary-slot-breakfast-photos-overflow')).toBeNull();

    // 3 foods: 3 photos (mixing photo and fallback drawing), no overflow badge.
    expect(screen.getByTestId('diary-slot-dinner-photo-0-image', hidden)).toHaveProp('source', {
      uri: photoA,
    });
    expect(screen.getByTestId('diary-slot-dinner-photo-1-drawing', hidden)).toBeTruthy();
    expect(screen.getByTestId('diary-slot-dinner-photo-2-image', hidden)).toHaveProp('source', {
      uri: photoB,
    });
    expect(screen.queryByTestId('diary-slot-dinner-photo-3', hidden)).toBeNull();
    expect(screen.queryByTestId('diary-slot-dinner-photos-overflow')).toBeNull();

    // 4 foods: 3 photos + "+1" overflow indicator.
    expect(screen.getByTestId('diary-slot-snacks-photo-0-image', hidden)).toHaveProp('source', {
      uri: photoA,
    });
    expect(screen.getByTestId('diary-slot-snacks-photo-1-image', hidden)).toHaveProp('source', {
      uri: photoB,
    });
    expect(screen.getByTestId('diary-slot-snacks-photo-2-image', hidden)).toHaveProp('source', {
      uri: photoC,
    });
    expect(screen.queryByTestId('diary-slot-snacks-photo-3', hidden)).toBeNull();
    expect(screen.getByTestId('diary-slot-snacks-photos-overflow')).toHaveTextContent('+1');
  });

  it('draws the figure of its own meal, hidden from screen readers, in each row', async () => {
    const hidden = { includeHiddenElements: true };
    const pathsOf = (node: ReturnType<typeof screen.getByTestId>) =>
      node.queryAll((child) => typeof child.props.d === 'string').map((child) => child.props.d);
    await renderView();

    const slots = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;
    const drawn = slots.map((slot) => {
      const figure = screen.getByTestId(`diary-slot-${slot}-figure`, hidden);
      expect(figure).toHaveProp('aria-hidden', true);
      return pathsOf(figure);
    });

    for (const [index, slot] of slots.entries()) {
      await render(
        <ThemeProvider>
          <MealFigure testID="reference" meal={slot} />
        </ThemeProvider>,
      );
      expect(drawn[index]).toEqual(pathsOf(screen.getByTestId('reference', hidden)));
    }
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

  it('opens the meal page from the row and food lookup from + as separate controls', async () => {
    await renderView();

    expect(screen.getByTestId('diary-slot-breakfast-open')).not.toContainElement(
      screen.getByTestId('diary-slot-breakfast-add-food'),
    );

    await press('diary-slot-breakfast-open');
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenLastCalledWith(`/(app)/nutrition/meal?date=${TODAY}&slot=breakfast`);

    await press('diary-slot-lunch-add-food');
    expect(push).toHaveBeenCalledTimes(2);
    expect(push).toHaveBeenLastCalledWith(`/(app)/nutrition/lookup?date=${TODAY}&slot=lunch`);

    await press('diary-prev-date-button');
    await press('diary-slot-dinner-open');
    expect(push).toHaveBeenCalledTimes(3);
    expect(push).toHaveBeenLastCalledWith('/(app)/nutrition/meal?date=2026-12-19&slot=dinner');
  });

  it('passes meal and lookup routes to onNavigate when provided', async () => {
    const onNavigate = jest.fn();
    await renderView({ onNavigate });

    await press('diary-slot-snacks-open');
    expect(onNavigate).toHaveBeenLastCalledWith(`/(app)/nutrition/meal?date=${TODAY}&slot=snacks`);

    await press('diary-slot-snacks-add-food');
    expect(onNavigate).toHaveBeenLastCalledWith(
      `/(app)/nutrition/lookup?date=${TODAY}&slot=snacks`,
    );
    expect(push).not.toHaveBeenCalled();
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
    expect(screen.getByTestId('diary-slot-breakfast-open')).toBeTruthy();
  });

  it('reloads the day when reloadKey changes, and not before', async () => {
    const rendered = await renderView({ reloadKey: 0 });
    expect(getMock).toHaveBeenCalledTimes(1);

    await rendered.rerender(view({ reloadKey: 1 }));
    await act(async () => {});
    expect(getMock).toHaveBeenCalledTimes(2);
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
