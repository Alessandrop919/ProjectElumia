import type {
  BarcodeLookupResponse,
  CustomFoodResponse,
  FoodCandidateResponse,
} from '@elumia/api-client';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { Platform } from 'react-native';

import {
  customFoodToCandidate,
  FoodLookupSections,
  type FoodLookupSectionsProps,
} from '@/features/nutrition/FoodLookupSections';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { MIN_TOUCH_TARGET } from '@/ui/tokens';

function makeCustomFood(overrides: Partial<CustomFoodResponse> = {}): CustomFoodResponse {
  return {
    id: 'food-1',
    name: 'Rolled Oats',
    brand: 'Elumia Pantry',
    barcode: null,
    calories_kcal_100g: 380,
    protein_g_100g: 13.5,
    carbs_g_100g: 67.2,
    fat_g_100g: 6.5,
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
  };
}

function makeOffCandidate(overrides: Partial<FoodCandidateResponse> = {}): FoodCandidateResponse {
  return {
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
    ...overrides,
  };
}

const NOT_FOUND_RESPONSE: BarcodeLookupResponse = {
  barcode: '00001234',
  found: false,
  food: null,
  prefill_name: 'Protein Crisp',
  prefill_brand: 'Elumia Labs',
};

function makeProps(overrides: Partial<FoodLookupSectionsProps> = {}): FoodLookupSectionsProps {
  return {
    searchQuery: '',
    appliedQuery: '',
    onSearchChange: jest.fn(),
    onSearchSubmit: jest.fn(),
    onScanBarcode: jest.fn(),
    onNewCustomFood: jest.fn(),
    barcodeOpen: false,
    onToggleBarcode: jest.fn(),
    barcodeInput: '',
    onBarcodeInputChange: jest.fn(),
    barcodeInputError: null,
    barcodeLoading: false,
    barcodeLookupError: null,
    onSubmitBarcode: jest.fn(),
    barcodeNotFound: null,
    onCreateCustomFoodFromBarcode: jest.fn(),
    onDismissBarcodeNotFound: jest.fn(),
    onRetryBarcodeNotFound: jest.fn(),
    customFoods: [makeCustomFood()],
    customTotal: 1,
    customHasMore: false,
    customLoading: false,
    customLoadingMore: false,
    customError: null,
    onRetryCustomFoods: jest.fn(),
    onLoadMoreCustomFoods: jest.fn(),
    offItems: [],
    offLoading: false,
    offError: null,
    onRetryOff: jest.fn(),
    onSelectFood: jest.fn(),
    ...overrides,
  };
}

async function renderSections(overrides: Partial<FoodLookupSectionsProps> = {}) {
  const props = makeProps(overrides);
  await render(
    <ThemeProvider>
      <FoodLookupSections {...props} />
    </ThemeProvider>,
  );
  return props;
}

describe('FoodLookupSections', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('renders First Light section headings, plain source labels, and accessible icon buttons without legacy tags', async () => {
    await renderSections({
      searchQuery: 'yogurt',
      appliedQuery: 'yogurt',
      offItems: [makeOffCandidate()],
    });

    expect(
      screen.getAllByRole('header').map((header) => header.props.children),
    ).toEqual(['Search and scan', 'Custom foods', 'Open Food Facts']);

    expect(screen.getByTestId('lookup-custom-item-food-1-badge')).toHaveTextContent('Custom');
    expect(screen.getByTestId('lookup-off-item-4006381333931-badge')).toHaveTextContent(
      'Open Food Facts',
    );
    expect(screen.getByTestId('lookup-custom-count')).toHaveTextContent('1 food');

    expect(screen.queryByText(/\[custom\]|\[off\]|LKP\./)).toBeNull();

    const searchBtn = screen.getByRole('button', { name: 'Search foods' });
    expect(searchBtn).toBe(screen.getByTestId('lookup-search-submit-button'));
    expect(searchBtn).toHaveStyle({ width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET });
  });

  it('handles search input changes, clearing, keyboard submit, and search button press', async () => {
    const props = await renderSections({ searchQuery: 'oats' });

    await fireEvent.changeText(screen.getByTestId('lookup-search-input'), 'yogurt');
    expect(props.onSearchChange).toHaveBeenCalledWith('yogurt');

    await fireEvent(screen.getByTestId('lookup-search-input'), 'submitEditing');
    await fireEvent.press(screen.getByTestId('lookup-search-submit-button'));
    expect(props.onSearchSubmit).toHaveBeenCalledTimes(2);

    await fireEvent.press(screen.getByRole('button', { name: 'Clear Search foods' }));
    expect(props.onSearchChange).toHaveBeenCalledWith('');
  });

  it('shows Scan barcode on native platforms and hides it on Web', async () => {
    const nativeProps = await renderSections();
    const scanButton = screen.getByTestId('lookup-scan-barcode-button');
    expect(scanButton).toBeOnTheScreen();
    await fireEvent.press(scanButton);
    expect(nativeProps.onScanBarcode).toHaveBeenCalledTimes(1);

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const webProps = await renderSections();
    expect(screen.queryByTestId('lookup-scan-barcode-button')).toBeNull();
    expect(screen.getByTestId('lookup-barcode-toggle-button')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('lookup-new-custom-food-button'));
    expect(webProps.onNewCustomFood).toHaveBeenCalledTimes(1);
  });

  it('handles manual barcode expand/collapse, validation error, lookup error, and not-found prefill recovery', async () => {
    const closedProps = await renderSections({ barcodeOpen: false });
    expect(screen.queryByTestId('lookup-barcode-panel')).toBeNull();
    expect(screen.getByTestId('lookup-barcode-toggle-button')).toHaveTextContent('Enter EAN/UPC');

    await fireEvent.press(screen.getByTestId('lookup-barcode-toggle-button'));
    expect(closedProps.onToggleBarcode).toHaveBeenCalledTimes(1);

    const openProps = await renderSections({
      barcodeOpen: true,
      barcodeInput: '123',
      barcodeInputError: 'Enter an 8, 12, 13, or 14-digit EAN/UPC barcode.',
      barcodeLookupError: 'Unable to look up barcode. Check your connection and try again.',
      barcodeNotFound: NOT_FOUND_RESPONSE,
    });

    expect(screen.getByTestId('lookup-barcode-toggle-button')).toHaveTextContent('Hide EAN/UPC');
    expect(screen.getByTestId('lookup-barcode-panel')).toBeOnTheScreen();
    expect(screen.getByTestId('lookup-barcode-input-error')).toHaveTextContent(
      'Enter an 8, 12, 13, or 14-digit EAN/UPC barcode.',
    );

    await fireEvent.changeText(screen.getByTestId('lookup-barcode-input'), '00001234');
    expect(openProps.onBarcodeInputChange).toHaveBeenCalledWith('00001234');

    await fireEvent.press(screen.getByTestId('lookup-barcode-submit-button'));
    expect(openProps.onSubmitBarcode).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('lookup-barcode-error-retry'));
    expect(openProps.onSubmitBarcode).toHaveBeenCalledTimes(2);

    expect(screen.getByTestId('lookup-barcode-not-found-text')).toHaveTextContent(
      'Barcode 00001234 not found',
    );
    expect(screen.getByTestId('lookup-barcode-prefill-hint')).toHaveTextContent(
      'Protein Crisp · Elumia Labs',
    );

    await fireEvent.press(screen.getByTestId('lookup-barcode-create-custom-button'));
    expect(openProps.onCreateCustomFoodFromBarcode).toHaveBeenCalledWith(NOT_FOUND_RESPONSE);

    await fireEvent.press(screen.getByTestId('lookup-barcode-retry-button'));
    expect(openProps.onRetryBarcodeNotFound).toHaveBeenCalledTimes(1);

    const dismissButton = screen.getByRole('button', { name: 'Dismiss barcode not found' });
    expect(dismissButton).toBe(screen.getByTestId('lookup-barcode-dismiss-button'));
    expect(dismissButton).toHaveStyle({ width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET });
    await fireEvent.press(dismissButton);
    expect(openProps.onDismissBarcodeNotFound).toHaveBeenCalledTimes(1);
  });

  it('shows Skeleton on initial Custom Foods load and EmptyState when none exist', async () => {
    await renderSections({
      customFoods: [],
      customTotal: null,
      customLoading: true,
    });
    expect(screen.getByTestId('lookup-custom-loading')).toBeOnTheScreen();
    expect(screen.queryByTestId('lookup-custom-empty')).toBeNull();

    const emptyProps = await renderSections({
      appliedQuery: 'quinoa',
      customFoods: [],
      customTotal: 0,
      customLoading: false,
    });
    expect(screen.getByTestId('lookup-custom-empty')).toBeOnTheScreen();
    expect(
      screen.getByTestId('lookup-custom-empty-figure', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.getByText('No custom foods matching "quinoa".')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('lookup-custom-empty-action'));
    expect(emptyProps.onNewCustomFood).toHaveBeenCalledTimes(1);
  });

  it('preserves loaded Custom Foods on error and handles pagination states', async () => {
    const secondFood = makeCustomFood({ id: 'food-2', name: 'Whey Isolate', brand: null });
    const props = await renderSections({
      customFoods: [makeCustomFood(), secondFood],
      customTotal: 12,
      customHasMore: true,
      customError: 'Unable to load custom foods. Check your connection and try again.',
    });

    expect(screen.getByTestId('lookup-custom-count')).toHaveTextContent('12 foods');
    expect(screen.getByTestId('lookup-custom-error')).toBeOnTheScreen();
    expect(screen.getByTestId('lookup-custom-item-food-1')).toBeOnTheScreen();
    expect(screen.getByTestId('lookup-custom-item-food-2')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('lookup-custom-error-retry'));
    expect(props.onRetryCustomFoods).toHaveBeenCalledTimes(1);

    const loadMore = screen.getByTestId('lookup-custom-load-more');
    expect(loadMore).toBeEnabled();
    await fireEvent.press(loadMore);
    expect(props.onLoadMoreCustomFoods).toHaveBeenCalledTimes(1);

    await renderSections({
      customFoods: [makeCustomFood()],
      customHasMore: true,
      customLoadingMore: true,
    });
    expect(screen.getByTestId('lookup-custom-load-more')).toBeBusy();
    expect(screen.getByTestId('lookup-custom-load-more')).toBeDisabled();

    await renderSections({
      customFoods: [makeCustomFood()],
      customHasMore: false,
    });
    expect(screen.queryByTestId('lookup-custom-load-more')).toBeNull();
  });

  it('handles Open Food Facts min query hint, loading skeleton, empty state, and 503 fallback without hiding Custom Foods', async () => {
    await renderSections({ appliedQuery: 'o' });
    expect(screen.getByTestId('lookup-off-hint')).toHaveTextContent(
      'Enter at least 2 characters to search Open Food Facts.',
    );
    expect(screen.queryByTestId('lookup-off-loading')).toBeNull();

    await renderSections({ appliedQuery: 'oa', offLoading: true });
    expect(screen.getByTestId('lookup-off-loading')).toBeOnTheScreen();

    await renderSections({ appliedQuery: 'xyz', offItems: [], offLoading: false });
    expect(screen.getByTestId('lookup-off-empty')).toBeOnTheScreen();
    expect(screen.getByText('No Open Food Facts matches for "xyz".')).toBeOnTheScreen();

    const offErrorProps = await renderSections({
      appliedQuery: 'oats',
      customFoods: [makeCustomFood({ id: 'food-oats', name: 'Rolled Oats' })],
      offError: 'Open Food Facts is temporarily unavailable.',
    });
    expect(screen.getByTestId('lookup-off-error')).toBeOnTheScreen();
    expect(screen.getByText('Open Food Facts is temporarily unavailable.')).toBeOnTheScreen();
    expect(screen.getByTestId('lookup-custom-item-food-oats')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('lookup-off-error-retry'));
    expect(offErrorProps.onRetryOff).toHaveBeenCalledTimes(1);
  });

  it('shows the photo, or a drawing without one, on every result, and the licence on Open Food Facts', async () => {
    const photo = 'https://images.openfoodfacts.org/images/products/400/front.200.jpg';
    const hidden = { includeHiddenElements: true };
    await renderSections({
      appliedQuery: 'yogurt',
      offItems: [
        makeOffCandidate({ off_code: '111', image_url: photo }),
        makeOffCandidate({ off_code: '222', image_url: null }),
      ],
    });

    expect(screen.getByTestId('lookup-off-item-111-thumb-image', hidden)).toHaveProp('source', { uri: photo });
    expect(screen.queryByTestId('lookup-off-item-222-thumb-image', hidden)).toBeNull();
    expect(screen.getByTestId('lookup-off-item-222-thumb-drawing', hidden)).toBeTruthy();
    expect(screen.getByTestId('lookup-custom-item-food-1-thumb-drawing', hidden)).toBeTruthy();
    // One per Open Food Facts row; the custom food has none.
    expect(screen.getAllByText('CC BY-SA')).toHaveLength(2);
  });

  it('invokes onSelectFood with normalized candidate for Custom Food and Open Food Facts rows', async () => {
    const customFood = makeCustomFood({ id: 'food-oats', name: 'Rolled Oats' });
    const offFood = makeOffCandidate({ off_code: '001122334455', food_name: 'Instant Oats' });
    const props = await renderSections({
      appliedQuery: 'oats',
      customFoods: [customFood],
      offItems: [offFood],
    });

    await fireEvent.press(screen.getByTestId('lookup-custom-item-food-oats'));
    expect(props.onSelectFood).toHaveBeenNthCalledWith(1, customFoodToCandidate(customFood));

    await fireEvent.press(screen.getByTestId('lookup-off-item-001122334455'));
    expect(props.onSelectFood).toHaveBeenNthCalledWith(2, offFood);
  });
});
