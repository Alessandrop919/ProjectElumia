import type { NutritionDiaryEntryResponse } from '@elumia/api-client';
import {
  applySavedMeal,
  createNutritionDiaryEntry,
  deleteNutritionDiaryEntry,
  getNutritionDiaryDay,
  listSavedMeals,
} from '@elumia/api-client';

import { notifyDiaryChanged } from '@/features/nutrition/diary-changes';
import {
  applySavedMealQuick,
  copySlotEntriesToDate,
  loadQuickLogData,
  undoDiaryEntries,
} from '@/features/nutrition/quick-log-actions';
import { apiClient } from '@/lib/api';

jest.mock('@elumia/api-client', () => {
  const actual = jest.requireActual('@elumia/api-client');
  return {
    ...actual,
    applySavedMeal: jest.fn(),
    createNutritionDiaryEntry: jest.fn(),
    deleteNutritionDiaryEntry: jest.fn(),
    getNutritionDiaryDay: jest.fn(),
    listSavedMeals: jest.fn(),
  };
});
jest.mock('@/features/nutrition/diary-changes', () => ({ notifyDiaryChanged: jest.fn() }));

const createMock = createNutritionDiaryEntry as jest.Mock;
const applyMock = applySavedMeal as jest.Mock;
const deleteMock = deleteNutritionDiaryEntry as jest.Mock;
const dayMock = getNutritionDiaryDay as jest.Mock;
const mealsMock = listSavedMeals as jest.Mock;
const notifyMock = notifyDiaryChanged as jest.Mock;

const ok = (data: unknown) => ({ data, response: { ok: true, status: 201 } });
const fail = (status: number) => ({ error: {}, response: { ok: false, status } });
const deleted = { response: { ok: true, status: 204 } };

const entry = (overrides: Partial<NutritionDiaryEntryResponse>): NutritionDiaryEntryResponse => ({
  id: 'old-1',
  entry_date: '2026-12-25',
  meal_slot: 'breakfast',
  source_type: 'open_food_facts',
  custom_food_id: null,
  off_code: '3017620422003',
  food_name: 'Yogurt',
  brand: 'Dairy',
  barcode: '3017620422003',
  quantity_g: 200,
  calories_kcal_100g: 59,
  protein_g_100g: 10.2,
  carbs_g_100g: 3.6,
  fat_g_100g: 0.4,
  consumed: { calories_kcal: 118, protein_g: 20.4, carbs_g: 7.2, fat_g: 0.8 },
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
  ...overrides,
});

const custom = entry({
  id: 'old-2',
  source_type: 'custom',
  custom_food_id: 'food-9',
  off_code: null,
  quantity_g: 60,
});

beforeEach(() => jest.resetAllMocks());

describe('loadQuickLogData', () => {
  it.each([
    ['2026-12-26', '2026-12-25'],
    ['2027-01-01', '2026-12-31'],
    ['2028-03-01', '2028-02-29'],
  ])('on %s loads the diary of %s and the saved meals', async (today, yesterday) => {
    dayMock.mockResolvedValue(ok({ date: yesterday }));
    mealsMock.mockResolvedValue(ok([]));

    await expect(loadQuickLogData(today)).resolves.toEqual({
      unauthorized: false,
      yesterday: { date: yesterday },
      savedMeals: [],
    });
    expect(dayMock).toHaveBeenCalledWith({ client: apiClient, query: { date: yesterday } });
    expect(mealsMock).toHaveBeenCalledWith({ client: apiClient });
  });

  it('keeps one load when the other fails', async () => {
    dayMock.mockRejectedValue(new Error('offline'));
    mealsMock.mockResolvedValue(ok([]));
    await expect(loadQuickLogData('2026-12-26')).resolves.toEqual({
      unauthorized: false,
      yesterday: null,
      savedMeals: [],
    });

    dayMock.mockResolvedValue(ok({ date: '2026-12-25' }));
    mealsMock.mockResolvedValue(fail(500));
    await expect(loadQuickLogData('2026-12-26')).resolves.toMatchObject({
      yesterday: { date: '2026-12-25' },
      savedMeals: null,
    });
  });

  it('flags a 401', async () => {
    dayMock.mockResolvedValue(ok({}));
    mealsMock.mockResolvedValue(fail(401));
    await expect(loadQuickLogData('2026-12-26')).resolves.toMatchObject({ unauthorized: true });
  });
});

describe('copySlotEntriesToDate', () => {
  it('sends OFF and custom payloads in order to the target date and slot', async () => {
    createMock
      .mockResolvedValueOnce(ok({ id: 'new-1' }))
      .mockResolvedValueOnce(ok({ id: 'new-2' }));

    await expect(
      copySlotEntriesToDate([entry({}), custom], '2026-12-26', 'lunch'),
    ).resolves.toEqual({ status: 'success', entryIds: ['new-1', 'new-2'] });

    expect(createMock.mock.calls.map(([options]) => options)).toEqual([
      {
        client: apiClient,
        body: {
          entry_date: '2026-12-26',
          meal_slot: 'lunch',
          item: {
            source_type: 'open_food_facts',
            off_code: '3017620422003',
            quantity_g: 200,
            snapshot: {
              food_name: 'Yogurt',
              brand: 'Dairy',
              barcode: '3017620422003',
              calories_kcal_100g: 59,
              protein_g_100g: 10.2,
              carbs_g_100g: 3.6,
              fat_g_100g: 0.4,
            },
          },
        },
      },
      {
        client: apiClient,
        body: {
          entry_date: '2026-12-26',
          meal_slot: 'lunch',
          item: { source_type: 'custom', custom_food_id: 'food-9', quantity_g: 60 },
        },
      },
    ]);
    expect(notifyMock).toHaveBeenCalledTimes(1);
  });

  it.each([0.1, 5000])('keeps a quantity of %s g', async (quantity_g) => {
    createMock.mockResolvedValue(ok({ id: 'new-1' }));
    await copySlotEntriesToDate([entry({ quantity_g })], '2026-12-26', 'lunch');
    expect(createMock.mock.calls[0][0].body.item.quantity_g).toBe(quantity_g);
  });

  it('continues after failures and returns the created IDs', async () => {
    createMock
      .mockResolvedValueOnce(fail(422))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(ok({ id: 'new-3' }));

    await expect(
      copySlotEntriesToDate([entry({}), entry({}), custom], '2026-12-26', 'lunch'),
    ).resolves.toEqual({ status: 'partial', entryIds: ['new-3'] });
    expect(notifyMock).toHaveBeenCalledTimes(1);
  });

  it('counts a deleted custom food as a failure without sending it', async () => {
    createMock.mockResolvedValue(ok({ id: 'new-1' }));
    const orphan = entry({ source_type: 'custom', off_code: null });

    await expect(
      copySlotEntriesToDate([orphan, entry({})], '2026-12-26', 'lunch'),
    ).resolves.toEqual({ status: 'partial', entryIds: ['new-1'] });
    expect(createMock).toHaveBeenCalledTimes(1);

    notifyMock.mockClear();
    await expect(copySlotEntriesToDate([orphan], '2026-12-26', 'lunch')).resolves.toEqual({
      status: 'failed',
      entryIds: [],
    });
    expect(notifyMock).not.toHaveBeenCalled();
  });

  it('reports total failure and still notifies', async () => {
    createMock.mockRejectedValue(new Error('offline'));
    await expect(copySlotEntriesToDate([entry({})], '2026-12-26', 'lunch')).resolves.toEqual({
      status: 'failed',
      entryIds: [],
    });
    expect(notifyMock).toHaveBeenCalledTimes(1);
  });

  it('stops at a 401', async () => {
    createMock.mockResolvedValueOnce(ok({ id: 'new-1' })).mockResolvedValueOnce(fail(401));

    await expect(
      copySlotEntriesToDate([entry({}), entry({}), custom], '2026-12-26', 'lunch'),
    ).resolves.toEqual({ status: 'unauthorized', entryIds: ['new-1'] });
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(notifyMock).toHaveBeenCalledTimes(1);
  });
});

describe('applySavedMealQuick', () => {
  const meal = { id: 'meal-1', item_count: 2 };
  const day = {
    slots: [{ meal_slot: 'dinner', entries: [{ id: 'before' }, { id: 'a' }, { id: 'b' }] }],
  };

  it('applies the meal and returns only the appended IDs', async () => {
    applyMock.mockResolvedValue(ok(day));

    await expect(applySavedMealQuick(meal, '2026-12-26', 'dinner')).resolves.toEqual({
      status: 'success',
      entryIds: ['a', 'b'],
    });
    expect(applyMock).toHaveBeenCalledWith({
      client: apiClient,
      path: { meal_id: 'meal-1' },
      body: { entry_date: '2026-12-26', meal_slot: 'dinner' },
    });
    expect(notifyMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['failed', () => applyMock.mockResolvedValue(fail(500))],
    ['failed', () => applyMock.mockRejectedValue(new Error('offline'))],
    ['unauthorized', () => applyMock.mockResolvedValue(fail(401))],
  ])('reports %s and still notifies', async (status, arrange) => {
    arrange();
    await expect(applySavedMealQuick(meal, '2026-12-26', 'dinner')).resolves.toEqual({
      status,
      entryIds: [],
    });
    expect(notifyMock).toHaveBeenCalledTimes(1);
  });
});

describe('undoDiaryEntries', () => {
  it('deletes every entry', async () => {
    deleteMock.mockResolvedValue(deleted);

    await expect(undoDiaryEntries(['a', 'b'])).resolves.toEqual({
      status: 'success',
      entryIds: ['a', 'b'],
    });
    expect(deleteMock.mock.calls.map(([options]) => options)).toEqual([
      { client: apiClient, path: { entry_id: 'a' } },
      { client: apiClient, path: { entry_id: 'b' } },
    ]);
    expect(notifyMock).toHaveBeenCalledTimes(1);
  });

  it('reports partial and total failure', async () => {
    deleteMock.mockResolvedValueOnce(deleted).mockRejectedValueOnce(new Error('offline'));
    await expect(undoDiaryEntries(['a', 'b'])).resolves.toEqual({
      status: 'partial',
      entryIds: ['a'],
    });

    deleteMock.mockResolvedValue(fail(500));
    await expect(undoDiaryEntries(['a', 'b'])).resolves.toEqual({
      status: 'failed',
      entryIds: [],
    });
    expect(notifyMock).toHaveBeenCalledTimes(2);
  });

  it('reports a 401 over other outcomes', async () => {
    deleteMock.mockResolvedValueOnce(deleted).mockResolvedValueOnce(fail(401));
    await expect(undoDiaryEntries(['a', 'b'])).resolves.toMatchObject({ status: 'unauthorized' });
    expect(notifyMock).toHaveBeenCalledTimes(1);
  });

  it('does nothing without IDs', async () => {
    await expect(undoDiaryEntries([])).resolves.toEqual({ status: 'success', entryIds: [] });
    expect(deleteMock).not.toHaveBeenCalled();
    expect(notifyMock).not.toHaveBeenCalled();
  });
});
