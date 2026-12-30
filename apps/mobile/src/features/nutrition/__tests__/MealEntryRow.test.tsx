import type { NutritionDiaryEntryResponse } from '@elumia/api-client';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { MealEntryRow, type MealEntryRowProps } from '@/features/nutrition/MealEntryRow';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { ICON_PATHS } from '@/ui/primitives/Icon';

const PHOTO = 'https://images.openfoodfacts.org/yogurt.jpg';
const HIDDEN = { includeHiddenElements: true };

const BASE_ENTRY: NutritionDiaryEntryResponse = {
  id: 'entry-1',
  entry_date: '2026-12-20',
  meal_slot: 'breakfast',
  source_type: 'open_food_facts',
  custom_food_id: null,
  off_code: '4006381333931',
  food_name: 'Greek yogurt',
  brand: 'Fage',
  barcode: '4006381333931',
  image_url: PHOTO,
  quantity_g: 200,
  calories_kcal_100g: 59,
  protein_g_100g: 10.2,
  carbs_g_100g: 3.6,
  fat_g_100g: 0.4,
  consumed: { calories_kcal: 118, protein_g: 20.4, carbs_g: 7.2, fat_g: 0.8 },
  created_at: '2026-12-20T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
};

function makeEntry(
  overrides: Partial<NutritionDiaryEntryResponse> = {},
): NutritionDiaryEntryResponse {
  return { ...BASE_ENTRY, ...overrides };
}

async function renderRow(
  overrides: Partial<NutritionDiaryEntryResponse> = {},
  onPress: MealEntryRowProps['onPress'] = jest.fn(),
) {
  return render(
    <ThemeProvider>
      <MealEntryRow entry={makeEntry(overrides)} onPress={onPress} />
    </ThemeProvider>,
  );
}

const textOf = (testID: string) => screen.getByTestId(testID).props.children;

describe('MealEntryRow', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders food photo, details, macros, calories, and accessible label', async () => {
    const onPress = jest.fn();
    await renderRow({}, onPress);

    const row = screen.getByTestId('diary-entry-entry-1');
    expect(row).toHaveProp('accessibilityRole', 'button');
    expect(row).toHaveProp(
      'accessibilityLabel',
      'Edit Greek yogurt, Fage, 200g, Open Food Facts, 118 kilocalories, protein 20.4 grams, carbs 7.2 grams, fat 0.8 grams',
    );
    expect(screen.getByText('Greek yogurt')).toBeTruthy();
    expect(screen.getByText('Fage')).toBeTruthy();
    expect(textOf('diary-entry-entry-1-quantity')).toBe('200g');
    expect(screen.getByLabelText('Open Food Facts', HIDDEN)).toHaveProp('role', 'img');
    expect(
      screen
        .getByLabelText('Open Food Facts', HIDDEN)
        .queryAll((node) => node.props.d === ICON_PATHS.onlineFood),
    ).not.toHaveLength(0);
    expect(screen.queryByText('Open Food Facts', HIDDEN)).toBeNull();
    for (const name of ['Protein', 'Carbs', 'Fat']) {
      expect(screen.getByLabelText(name, HIDDEN)).toHaveProp('role', 'img');
    }
    expect(textOf('diary-entry-entry-1-protein')).toBe('20.4g');
    expect(textOf('diary-entry-entry-1-carbs')).toBe('7.2g');
    expect(textOf('diary-entry-entry-1-fat')).toBe('0.8g');
    expect(textOf('diary-entry-entry-1-kcal')).toBe('118 kcal');

    const thumb = screen.getByTestId('diary-entry-entry-1-thumb', HIDDEN);
    expect(thumb).toHaveProp('aria-hidden', true);
    expect(screen.getByTestId('diary-entry-entry-1-thumb-image', HIDDEN)).toHaveProp('source', {
      uri: PHOTO,
    });

    await fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each([null, undefined, '', '   '])(
    'shows the drawing fallback when image_url is %j',
    async (image_url) => {
      await renderRow({ image_url });

      expect(screen.queryByTestId('diary-entry-entry-1-thumb-image', HIDDEN)).toBeNull();
      expect(screen.getByTestId('diary-entry-entry-1-thumb-drawing', HIDDEN)).toBeTruthy();
    },
  );

  it('falls back to the drawing when the photo fails to load', async () => {
    await renderRow();

    await fireEvent(screen.getByTestId('diary-entry-entry-1-thumb-image', HIDDEN), 'error', {
      error: 'not found',
    });

    expect(screen.queryByTestId('diary-entry-entry-1-thumb-image', HIDDEN)).toBeNull();
    expect(screen.getByTestId('diary-entry-entry-1-thumb-drawing', HIDDEN)).toBeTruthy();
  });

  it('renders a custom food without brand and omits brand from the accessible label', async () => {
    await renderRow({
      source_type: 'custom',
      custom_food_id: 'food-9',
      off_code: null,
      brand: null,
      barcode: null,
      image_url: null,
    });

    expect(screen.getByLabelText('Custom', HIDDEN)).toHaveProp('role', 'img');
    expect(
      screen
        .getByLabelText('Custom', HIDDEN)
        .queryAll((node) => node.props.d === ICON_PATHS.customFood),
    ).not.toHaveLength(0);
    expect(screen.queryByLabelText('Open Food Facts', HIDDEN)).toBeNull();
    expect(screen.getByTestId('diary-entry-entry-1')).toHaveProp(
      'accessibilityLabel',
      'Edit Greek yogurt, 200g, Custom, 118 kilocalories, protein 20.4 grams, carbs 7.2 grams, fat 0.8 grams',
    );
  });

  it.each([
    [0.1, '0.1g'],
    [0, '0g'],
    [-1, '0g'],
    [5000, '5000g'],
  ])('formats quantity boundary %s as %s', async (quantity_g, expected) => {
    await renderRow({ quantity_g });
    expect(textOf('diary-entry-entry-1-quantity')).toBe(expected);
  });

  it('handles zero, rounding boundary, and large macro/name values', async () => {
    const longName = 'Extra creamy strained traditional Greek yogurt with wildflower honey';
    await renderRow({
      food_name: longName,
      consumed: { calories_kcal: 9999.5, protein_g: 999.94, carbs_g: 0, fat_g: -0.5 },
    });

    expect(screen.getByText(longName)).toBeTruthy();
    expect(textOf('diary-entry-entry-1-kcal')).toBe('10000 kcal');
    expect(textOf('diary-entry-entry-1-protein')).toBe('999.9g');
    expect(textOf('diary-entry-entry-1-carbs')).toBe('0g');
    expect(textOf('diary-entry-entry-1-fat')).toBe('0g');
  });
});
