import { fireEvent, render, screen } from '@testing-library/react-native';

import type { SavedMealItemDraft } from '@/features/nutrition/SavedMealEditorView';
import {
  SavedMealItemsSection,
  type SavedMealItemsSectionProps,
} from '@/features/nutrition/SavedMealItemsSection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

const handlers = {
  onAddFood: jest.fn(),
  onQuantityChange: jest.fn(),
  onMoveItem: jest.fn(),
  onRemoveItem: jest.fn(),
};

const item = (localId: string, overrides?: Partial<SavedMealItemDraft>): SavedMealItemDraft => ({
  localId,
  sourceType: 'custom',
  customFoodId: localId,
  offCode: null,
  foodName: `Food ${localId}`,
  brand: null,
  barcode: null,
  caloriesKcal100g: 100,
  proteinG100g: 10,
  carbsG100g: 20,
  fatG100g: 5,
  quantityInput: '100',
  ...overrides,
});

const many = (count: number) => Array.from({ length: count }, (_, index) => item(`${index}`));

const renderSection = (props: Partial<SavedMealItemsSectionProps> = {}) =>
  render(
    <ThemeProvider>
      <SavedMealItemsSection items={[item('a'), item('b'), item('c')]} {...handlers} {...props} />
    </ThemeProvider>,
  );

const textOf = (testID: string) => screen.getByTestId(testID).props.children;

const rollup = () =>
  ['kcal', 'protein', 'carbs', 'fat'].map((k) => textOf(`saved-meal-rollup-${k}`));

describe('SavedMealItemsSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sums the rollup from scaled quantities, with a comma as decimal mark', async () => {
    await renderSection({
      items: [item('a', { quantityInput: '150' }), item('b', { quantityInput: '50,5' })],
    });

    expect(rollup()).toEqual(['201', '20.1g', '40.1g', '10g']);
    expect(textOf('saved-meal-item-0-macros')).toBe('150 kcal · P 15g · C 30g · F 7.5g');
  });

  it('rounds the rollup once, not per item', async () => {
    const small = { proteinG100g: 0.4, quantityInput: '10' };
    await renderSection({ items: [item('a', small), item('b', small), item('c', small)] });

    // Each item rounds to 0g, the sum is 0.12g.
    expect(textOf('saved-meal-rollup-protein')).toBe('0.1g');
  });

  it.each([
    ['0.1', true],
    ['5000', true],
    ['0.09', false],
    ['5000.01', false],
    ['', false],
    ['abc', false],
  ])('counts a quantity of "%s" only when it is in bounds: %s', async (quantityInput, valid) => {
    await renderSection({ items: [item('a'), item('b', { quantityInput })] });

    const added = valid ? Number(quantityInput) : 0;
    expect(textOf('saved-meal-rollup-kcal')).toBe(String(Math.round(100 + added)));
    if (valid) {
      expect(textOf('saved-meal-item-1-macros')).toContain('kcal');
    } else {
      expect(textOf('saved-meal-item-1-macros')).toBe('Enter valid grams (0.1–5,000 g)');
    }
  });

  it('shows the source in words and the brand', async () => {
    await renderSection({
      items: [item('a', { brand: 'Elumia Pantry' }), item('b', { sourceType: 'open_food_facts' })],
    });

    expect(textOf('saved-meal-item-0-badge')).toBe('Custom');
    expect(textOf('saved-meal-item-1-badge')).toBe('Open Food Facts');
    expect(screen.getByText('Elumia Pantry')).toBeTruthy();
  });

  it.each([
    [29, true, false],
    [30, false, false],
    [31, false, true],
  ])('with %i items, can add: %s, shows the cap notice: %s', async (count, canAdd, notice) => {
    await renderSection({ items: many(count) });

    const add = screen.getByTestId('saved-meal-add-food-button');
    if (canAdd) {
      expect(add).toBeEnabled();
    } else {
      expect(add).toBeDisabled();
    }
    await fireEvent.press(add);
    expect(handlers.onAddFood).toHaveBeenCalledTimes(canAdd ? 1 : 0);
    expect(screen.queryByTestId('saved-meal-item-cap-notice') !== null).toBe(notice);
  });

  it('says how many items to remove over the cap', async () => {
    await renderSection({ items: many(32) });

    expect(textOf('saved-meal-item-cap-notice-text')).toBe(
      'Saved meals support up to 30 items (currently 32). Remove 2 items before saving.',
    );
  });

  it('disables moving the first item up and the last item down', async () => {
    await renderSection();

    expect(screen.getByTestId('saved-meal-item-0-move-up')).toBeDisabled();
    expect(screen.getByTestId('saved-meal-item-0-move-down')).toBeEnabled();
    expect(screen.getByTestId('saved-meal-item-2-move-up')).toBeEnabled();
    expect(screen.getByTestId('saved-meal-item-2-move-down')).toBeDisabled();

    await fireEvent.press(screen.getByTestId('saved-meal-item-0-move-up'));
    await fireEvent.press(screen.getByTestId('saved-meal-item-2-move-down'));
    expect(handlers.onMoveItem).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('Move Food b up'));
    await fireEvent.press(screen.getByLabelText('Move Food b down'));
    expect(handlers.onMoveItem.mock.calls).toEqual([
      [1, -1],
      [1, 1],
    ]);
  });

  it('reports removal and quantity edits by item', async () => {
    await renderSection();

    await fireEvent.press(screen.getByLabelText('Remove Food b'));
    await fireEvent.changeText(screen.getByLabelText('Quantity of Food c in grams'), '35,5');

    expect(handlers.onRemoveItem).toHaveBeenCalledWith('b');
    expect(handlers.onQuantityChange).toHaveBeenCalledWith('c', '35,5');
  });

  it('shows a quantity error on its own item only', async () => {
    await renderSection({ quantityErrors: { b: 'Enter a quantity between 0.1 and 5,000 g.' } });

    expect(textOf('saved-meal-item-1-quantity-error')).toBe(
      'Enter a quantity between 0.1 and 5,000 g.',
    );
    expect(screen.queryByTestId('saved-meal-item-0-quantity-error')).toBeNull();
    expect(screen.queryByTestId('saved-meal-item-2-quantity-error')).toBeNull();
  });

  it('shows the empty state, zero totals, and the items error', async () => {
    await renderSection({ items: [], itemsError: 'Add at least 1 food item to save this meal.' });

    expect(screen.getByTestId('saved-meal-items-empty')).toBeTruthy();
    expect(textOf('saved-meal-items-error')).toBe('Add at least 1 food item to save this meal.');
    expect(rollup()).toEqual(['0', '0g', '0g', '0g']);
    expect(screen.getByTestId('saved-meal-add-food-button')).toBeEnabled();
  });

  it('locks every control while disabled', async () => {
    await renderSection({ disabled: true });

    for (const id of ['add-food-button', 'item-1-move-up', 'item-1-move-down', 'item-1-remove']) {
      expect(screen.getByTestId(`saved-meal-${id}`)).toBeDisabled();
    }
    expect(screen.getByTestId('saved-meal-item-1-quantity').props.editable).toBe(false);
  });
});
