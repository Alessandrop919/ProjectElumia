// One-tap quick-log writes and their Undo, with no UI: US-0032 AC-13.
// Every write notifies mounted diaries, even on failure: a response can be lost after the commit.
import type {
  NutritionDiaryDayResponse,
  NutritionDiaryEntryResponse,
  SavedMealSummaryResponse,
} from '@elumia/api-client';
import {
  applySavedMeal,
  createNutritionDiaryEntry,
  deleteNutritionDiaryEntry,
  getNutritionDiaryDay,
  listSavedMeals,
} from '@elumia/api-client';

import { extractAppliedEntryIds } from '@/features/nutrition/ApplySavedMealSheet';
import { notifyDiaryChanged } from '@/features/nutrition/diary-changes';
import { type MealSlot, stepIsoDate } from '@/features/nutrition/formatting';
import { buildDiaryEntryBody } from '@/features/nutrition/LogFoodSheet';
import { apiClient } from '@/lib/api';

/** `unauthorized` is a 401: show nothing. */
export type QuickLogStatus = 'success' | 'partial' | 'failed' | 'unauthorized';

export interface QuickLogResult {
  status: QuickLogStatus;
  /** The entries created, or for Undo the entries deleted. */
  entryIds: string[];
}

export interface QuickLogData {
  unauthorized: boolean;
  /** `null` when it could not be loaded. */
  yesterday: NutritionDiaryDayResponse | null;
  /** `null` when they could not be loaded. */
  savedMeals: SavedMealSummaryResponse[] | null;
}

function statusOf(done: number, total: number): QuickLogStatus {
  if (done === total) {
    return 'success';
  }
  return done > 0 ? 'partial' : 'failed';
}

/** `today` is a valid `YYYY-MM-DD` date. One failed load does not hide the other. */
export async function loadQuickLogData(today: string): Promise<QuickLogData> {
  const [day, meals] = await Promise.all([
    getNutritionDiaryDay({ client: apiClient, query: { date: stepIsoDate(today, -1) } }).catch(
      () => null,
    ),
    listSavedMeals({ client: apiClient }).catch(() => null),
  ]);
  return {
    unauthorized: day?.response?.status === 401 || meals?.response?.status === 401,
    yesterday: day?.data ?? null,
    savedMeals: meals?.data ?? null,
  };
}

/**
 * Re-creates each entry from its snapshot, one `POST` at a time so the diary keeps their order.
 * A custom food that was deleted cannot be copied and counts as a failure.
 */
export async function copySlotEntriesToDate(
  entries: readonly NutritionDiaryEntryResponse[],
  targetDate: string,
  targetSlot: MealSlot,
): Promise<QuickLogResult> {
  const entryIds: string[] = [];
  let attempted = false;
  try {
    for (const entry of entries) {
      const body = buildDiaryEntryBody(entry, targetDate, targetSlot, entry.quantity_g);
      if (!body) {
        continue;
      }
      attempted = true;
      try {
        const result = await createNutritionDiaryEntry({ client: apiClient, body });
        if (result.response?.status === 401) {
          return { status: 'unauthorized', entryIds };
        }
        if (result.data) {
          entryIds.push(result.data.id);
        }
      } catch {
        // Counted as a failure; the remaining entries are still tried.
      }
    }
    return { status: statusOf(entryIds.length, entries.length), entryIds };
  } finally {
    if (attempted) {
      notifyDiaryChanged();
    }
  }
}

export async function applySavedMealQuick(
  meal: Pick<SavedMealSummaryResponse, 'id' | 'item_count'>,
  targetDate: string,
  targetSlot: MealSlot,
): Promise<QuickLogResult> {
  try {
    const result = await applySavedMeal({
      client: apiClient,
      path: { meal_id: meal.id },
      body: { entry_date: targetDate, meal_slot: targetSlot },
    });
    if (result.response?.status === 401) {
      return { status: 'unauthorized', entryIds: [] };
    }
    if (!result.data) {
      return { status: 'failed', entryIds: [] };
    }
    return {
      status: 'success',
      entryIds: extractAppliedEntryIds(result.data, targetSlot, meal.item_count),
    };
  } catch {
    return { status: 'failed', entryIds: [] };
  } finally {
    notifyDiaryChanged();
  }
}

export async function undoDiaryEntries(entryIds: readonly string[]): Promise<QuickLogResult> {
  if (entryIds.length === 0) {
    return { status: 'success', entryIds: [] };
  }
  let unauthorized = false;
  const removed: string[] = [];
  await Promise.all(
    entryIds.map(async (entryId) => {
      try {
        const { response } = await deleteNutritionDiaryEntry({
          client: apiClient,
          path: { entry_id: entryId },
        });
        if (response?.status === 401) {
          unauthorized = true;
        } else if (response?.ok) {
          removed.push(entryId);
        }
      } catch {
        // Counted as a failure.
      }
    }),
  );
  notifyDiaryChanged();
  return {
    status: unauthorized ? 'unauthorized' : statusOf(removed.length, entryIds.length),
    entryIds: removed,
  };
}
