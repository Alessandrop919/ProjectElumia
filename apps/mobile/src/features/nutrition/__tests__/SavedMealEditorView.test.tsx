import type {
  LibraryFoodResponse,
  NutritionDiaryEntryResponse,
  SavedMealDetailResponse,
  SavedMealItemResponse,
} from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { BackHandler, Text } from 'react-native';

import {
  MAX_SAVED_MEAL_ITEMS,
  navigateBackToSavedMeals,
  SAVED_MEALS_ROUTE,
  type SavedMealEditorViewProps,
  SavedMealEditorView,
  savedMealItemFromCandidate,
  savedMealItemFromDiaryEntry,
  savedMealItemFromResponse,
  useSavedMealDiscardGuard,
  type UseSavedMealDiscardGuardOptions,
} from '@/features/nutrition/SavedMealEditorView';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

const SAVE_ERROR = 'Unable to save meal changes.';
const NAME_REQUIRED = 'Enter a meal name (1–80 characters).';
const NAME_INVALID = 'Meal name must be 1–80 characters without control characters.';
const QUANTITY_INVALID = 'Enter a quantity between 0.1 and 5,000 g.';

const STORED_ITEM: SavedMealItemResponse = {
  id: 'smi-1',
  item_order: 0,
  source_type: 'custom',
  custom_food_id: 'cf-historical',
  off_code: null,
  food_name: 'Historical Oats',
  brand: 'Old Brand',
  barcode: '12345678',
  calories_kcal_100g: 360,
  protein_g_100g: 12,
  carbs_g_100g: 62,
  fat_g_100g: 6.5,
  quantity_g: 100,
  totals: { calories_kcal: 360, protein_g: 12, carbs_g: 62, fat_g: 6.5 },
};

const STORED_SNAPSHOT = {
  food_name: 'Historical Oats',
  brand: 'Old Brand',
  barcode: '12345678',
  calories_kcal_100g: 360,
  protein_g_100g: 12,
  carbs_g_100g: 62,
  fat_g_100g: 6.5,
};

const LIVE_FOOD: LibraryFoodResponse = {
  source_type: 'custom',
  custom_food_id: 'cf-live',
  off_code: null,
  food_name: 'Whey Isolate',
  brand: null,
  barcode: null,
  calories_kcal_100g: 370,
  protein_g_100g: 85,
  carbs_g_100g: 3,
  fat_g_100g: 1.5,
  last_used_at: '2026-12-25T08:00:00Z',
};

const SAVED = { id: 'meal-1' } as SavedMealDetailResponse;

const loadCustom = async () => ({ data: { items: [LIVE_FOOD] } });
const searchOff = async () => ({ data: { items: [] } });

const onSubmit = jest.fn();
const onCancel = jest.fn();
const onSuccess = jest.fn();
const onDirtyChange = jest.fn();

const drafts = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    savedMealItemFromResponse({ ...STORED_ITEM, id: `smi-${index}` }),
  );

async function renderEditor(props: Partial<SavedMealEditorViewProps> = {}) {
  const element = (
    <ThemeProvider>
      <SavedMealEditorView
        initialName="Morning Oats"
        initialItems={drafts(1)}
        submitLabel="Save Meal"
        saveErrorFallback={SAVE_ERROR}
        onSubmit={onSubmit}
        onCancel={onCancel}
        onSuccess={onSuccess}
        onDirtyChange={onDirtyChange}
        loadCustom={loadCustom}
        searchOff={searchOff}
        {...props}
      />
    </ThemeProvider>
  );
  return render(element);
}

const type = (testID: string, text: string) =>
  fireEvent.changeText(screen.getByTestId(testID), text);
const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const save = () => press('saved-meal-save-button');

beforeEach(() => {
  jest.clearAllMocks();
  onSubmit.mockResolvedValue({ data: SAVED });
});

describe('SavedMealEditorView validation', () => {
  it.each([
    ['1 character', 'a', 'a'],
    ['80 characters', 'a'.repeat(80), 'a'.repeat(80)],
    ['80 characters once trimmed', `  ${'a'.repeat(80)}  `, 'a'.repeat(80)],
    ['the first and last printable ASCII', 'a ~b', 'a ~b'],
  ])('accepts a name of %s', async (_label, typed, sent) => {
    await renderEditor();
    await type('saved-meal-name-input', typed);
    await save();

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: sent }));
    expect(screen.queryByTestId('saved-meal-name-input-error')).toBeNull();
    expect(onSuccess).toHaveBeenCalledWith(SAVED);
  });

  it.each([
    ['empty', '', NAME_REQUIRED],
    ['blank', '   ', NAME_REQUIRED],
    ['81 characters', 'a'.repeat(81), NAME_INVALID],
    ['U+0000 inside', 'a\u0000b', NAME_INVALID],
    ['U+001F inside', 'a\u001fb', NAME_INVALID],
    ['U+007F inside', 'a\u007fb', NAME_INVALID],
  ])('rejects a name that is %s', async (_label, typed, message) => {
    await renderEditor();
    await type('saved-meal-name-input', typed);
    await save();

    expect(screen.getByTestId('saved-meal-name-input-error').props.children).toBe(message);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ['0.1', 0.1],
    ['5000', 5000],
    ['35,5', 35.5],
  ])('accepts a quantity of %s g', async (typed, grams) => {
    await renderEditor();
    await type('saved-meal-item-0-quantity', typed);
    await save();

    expect(onSubmit.mock.calls[0][0].items[0].quantity_g).toBe(grams);
  });

  it.each(['', '0', '0.09', '5000.01', 'abc'])('rejects a quantity of "%s" g', async (typed) => {
    await renderEditor();
    await type('saved-meal-item-0-quantity', typed);
    await save();

    expect(screen.getByText(QUANTITY_INVALID)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('asks for at least one item', async () => {
    await renderEditor({ initialItems: [] });
    await save();

    expect(screen.getByTestId('saved-meal-items-error').props.children).toBe(
      'Add at least 1 food item to save this meal.',
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects a source-less item instead of dropping it', async () => {
    const [item] = drafts(1);
    await renderEditor({
      initialItems: [{ ...item, customFoodId: null, preservedSnapshot: undefined }],
    });
    await save();

    expect(screen.getByText('Food reference is missing required source data.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('SavedMealEditorView item cap', () => {
  it('stops adding at the cap', async () => {
    await renderEditor({ initialItems: drafts(MAX_SAVED_MEAL_ITEMS - 1) });
    expect(screen.getByTestId('saved-meal-add-food-button')).not.toBeDisabled();

    await press('saved-meal-add-food-button');
    await press('saved-meal-picker-custom-item-cf-live');

    expect(screen.getByTestId('saved-meal-items-count').props.children).toBe('30 of 30');
    expect(screen.getByTestId('saved-meal-add-food-button')).toBeDisabled();
    await save();
    expect(onSubmit.mock.calls[0][0].items).toHaveLength(30);
  });

  it('blocks saving 31 items until one is removed', async () => {
    await renderEditor({ initialItems: drafts(MAX_SAVED_MEAL_ITEMS + 1) });

    expect(screen.getByTestId('saved-meal-item-cap-notice')).toBeTruthy();
    expect(screen.getByTestId('saved-meal-save-button')).toBeDisabled();
    await save();
    expect(onSubmit).not.toHaveBeenCalled();

    await press('saved-meal-item-30-remove');
    await save();
    expect(onSubmit.mock.calls[0][0].items).toHaveLength(30);
  });
});

describe('SavedMealEditorView payload and draft integrity', () => {
  it('keeps the stored snapshot, lets a new custom food be snapshotted by the API', async () => {
    await renderEditor();
    await press('saved-meal-add-food-button');
    await press('saved-meal-picker-custom-item-cf-live');
    await save();

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Morning Oats',
      items: [
        {
          source_type: 'custom',
          custom_food_id: 'cf-historical',
          snapshot: STORED_SNAPSHOT,
          quantity_g: 100,
        },
        { source_type: 'custom', custom_food_id: 'cf-live', quantity_g: 100 },
      ],
      itemsUnchangedFromInitial: false,
    });
  });

  it.each([
    ['the same quantity written differently', '100,0', true],
    ['another quantity', '101', false],
  ])('reports items unchanged for %s', async (_label, typed, unchanged) => {
    await renderEditor();
    await type('saved-meal-item-0-quantity', typed);
    await save();

    expect(onSubmit.mock.calls[0][0].itemsUnchangedFromInitial).toBe(unchanged);
  });

  it('reports reordered items as changed and sends them in the new order', async () => {
    await renderEditor({
      initialItems: ['cf-first', 'cf-second'].map((id) =>
        savedMealItemFromResponse({ ...STORED_ITEM, id, custom_food_id: id }),
      ),
    });
    await press('saved-meal-item-1-move-up');
    await save();

    const [payload] = onSubmit.mock.calls[0];
    expect(payload.itemsUnchangedFromInitial).toBe(false);
    expect(payload.items.map((item: { custom_food_id: string }) => item.custom_food_id)).toEqual([
      'cf-second',
      'cf-first',
    ]);
  });

  it('saves a stored Open Food Facts item and a custom item whose food was deleted', async () => {
    await renderEditor({
      initialItems: [
        savedMealItemFromResponse({
          ...STORED_ITEM,
          id: 'smi-off',
          source_type: 'open_food_facts',
          custom_food_id: null,
          off_code: 'off-1',
        }),
        savedMealItemFromResponse({ ...STORED_ITEM, id: 'smi-gone', custom_food_id: null }),
      ],
    });
    await save();

    expect(onSubmit.mock.calls[0][0].items).toStrictEqual([
      {
        source_type: 'open_food_facts',
        off_code: 'off-1',
        snapshot: STORED_SNAPSHOT,
        quantity_g: 100,
      },
      { source_type: 'custom', custom_food_id: null, snapshot: STORED_SNAPSHOT, quantity_g: 100 },
    ]);
  });

  it('tracks dirtiness against the initial draft', async () => {
    await renderEditor();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);

    await type('saved-meal-name-input', 'Other');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    await type('saved-meal-name-input', 'Morning Oats');
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);

    await type('saved-meal-item-0-quantity', '120');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });
});

describe('SavedMealEditorView saving', () => {
  it('sends one request and locks every control while saving', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    onSubmit.mockReturnValue(new Promise((done) => (resolve = done)));
    await renderEditor();

    await save();
    await save();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('saved-meal-name-input').props.editable).toBe(false);
    expect(screen.getByTestId('saved-meal-item-0-quantity').props.editable).toBe(false);
    for (const testID of [
      'saved-meal-add-food-button',
      'saved-meal-item-0-remove',
      'saved-meal-cancel-button',
      'saved-meal-save-button',
    ]) {
      expect(screen.getByTestId(testID)).toBeDisabled();
    }

    await act(async () => resolve({ data: SAVED }));
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('saved-meal-save-button')).not.toBeDisabled();
  });

  it('is locked while the screen is busy', async () => {
    await renderEditor({ submitting: true });
    await save();

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId('saved-meal-cancel-button')).toBeDisabled();
  });

  it('shows nothing on 401', async () => {
    onSubmit.mockResolvedValue({ error: {}, response: { status: 401 } });
    await renderEditor();
    await save();

    expect(screen.queryByTestId('saved-meal-save-error')).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('maps the server name error, keeps the draft, and retries', async () => {
    onSubmit.mockResolvedValueOnce({
      error: {
        error: {
          code: 'validation_error',
          message: 'Check the meal.',
          details: [{ loc: ['body', 'name'], msg: 'Name already used.' }],
        },
      },
      response: { status: 422 },
    });
    await renderEditor();
    await type('saved-meal-name-input', 'Taken');
    await save();

    expect(screen.getByTestId('saved-meal-name-input-error').props.children).toBe(
      'Name already used.',
    );
    expect(screen.getByText('Check the meal.')).toBeTruthy();
    expect(screen.getByTestId('saved-meal-name-input').props.value).toBe('Taken');

    await press('saved-meal-save-error-retry');
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSuccess).toHaveBeenCalledWith(SAVED);
  });

  it('shows a thrown error until the draft is edited', async () => {
    onSubmit.mockRejectedValue(new Error('Connection dropped'));
    await renderEditor();
    await save();
    expect(screen.getByText('Connection dropped')).toBeTruthy();

    await type('saved-meal-item-0-quantity', '150');
    expect(screen.queryByTestId('saved-meal-save-error')).toBeNull();
  });
});

function Guard(props: UseSavedMealDiscardGuardOptions) {
  const { requestLeave, discardModal } = useSavedMealDiscardGuard(props);
  return (
    <>
      {discardModal}
      <Text testID="leave" onPress={requestLeave}>
        Back
      </Text>
    </>
  );
}

describe('useSavedMealDiscardGuard', () => {
  const onDiscard = jest.fn();
  let hardwareBack: () => boolean | null | undefined;
  let screenOptions: jest.SpyInstance;

  beforeEach(() => {
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, listener) => {
      hardwareBack = () => listener({} as never);
      return { remove: jest.fn() };
    });
    screenOptions = jest.spyOn(Stack, 'Screen');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderGuard = (dirty: boolean, busy = false) =>
    render(
      <ThemeProvider>
        <Guard dirty={dirty} busy={busy} onDiscard={onDiscard} />
      </ThemeProvider>,
    );
  const gestureEnabled = () => screenOptions.mock.lastCall?.[0].options.gestureEnabled;

  it('leaves a clean draft at once', async () => {
    await renderGuard(false);

    expect(hardwareBack()).toBe(false);
    expect(gestureEnabled()).toBe(true);
    await press('leave');
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('confirms before dropping a dirty draft', async () => {
    await renderGuard(true);
    expect(gestureEnabled()).toBe(false);

    await act(async () => {
      expect(hardwareBack()).toBe(true);
    });
    expect(screen.getByText('Discard unsaved changes?')).toBeTruthy();

    await press('saved-meal-discard-cancel');
    expect(screen.queryByTestId('saved-meal-discard-confirm')).toBeNull();
    expect(onDiscard).not.toHaveBeenCalled();

    await press('leave');
    await press('saved-meal-discard-confirm');
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['dirty', true],
    ['clean', false],
  ])('holds the screen while busy with a %s draft', async (_label, dirty) => {
    await renderGuard(dirty, true);

    expect(hardwareBack()).toBe(true);
    expect(gestureEnabled()).toBe(false);
    await press('leave');
    expect(screen.queryByTestId('saved-meal-discard-confirm')).toBeNull();
    expect(onDiscard).not.toHaveBeenCalled();
  });
});

describe('conversion and navigation helpers', () => {
  it('snapshots a diary entry', () => {
    const entry = { ...STORED_ITEM, id: 'entry-1' } as unknown as NutritionDiaryEntryResponse;

    expect(savedMealItemFromDiaryEntry(entry)).toMatchObject({
      localId: 'entry-1',
      quantityInput: '100',
      initialQuantityGrams: 100,
      preservedSnapshot: STORED_SNAPSHOT,
    });
  });

  it('snapshots a picked Open Food Facts item but not a custom food', () => {
    const candidate = {
      ...STORED_SNAPSHOT,
      custom_food_id: null,
      off_code: 'off-1',
      source_type: 'open_food_facts' as const,
    };

    expect(savedMealItemFromCandidate(candidate, 'added-1').preservedSnapshot).toEqual(
      STORED_SNAPSHOT,
    );
    expect(
      savedMealItemFromCandidate({ ...candidate, source_type: 'custom' }, 'added-2')
        .preservedSnapshot,
    ).toBeUndefined();
  });

  it('goes back, or to the Meals tab without history', () => {
    const router = { back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
    navigateBackToSavedMeals(router);
    expect(router.back).toHaveBeenCalledTimes(1);

    navigateBackToSavedMeals({ ...router, canGoBack: () => false });
    expect(router.replace).toHaveBeenCalledWith(SAVED_MEALS_ROUTE);
  });
});
