import type { Href, useRouter } from 'expo-router';

interface TabsState {
  routes: readonly {
    name: string;
    state?: { routes: readonly { name: string; params?: object }[] };
  }[];
}

const DISPOSABLE_NUTRITION_ROUTES = new Set(['lookup', 'scanner']);

/**
 * Opens the Nutrition Diary from another tab, reusing the root already in the Nutrition stack.
 *
 * `dismissTo` does nothing across tabs, so this navigates and then pops disposable lookup/scanner
 * screens. Active target or food/meal drafts stay protected beneath Diary so Back returns to them.
 */
export function openNutritionDiary(
  router: Pick<ReturnType<typeof useRouter>, 'navigate' | 'dismissAll'>,
  tabs: TabsState | undefined,
  date?: string,
) {
  const stack = tabs?.routes.find((route) => route.name === 'nutrition')?.state?.routes ?? [];
  const [root, ...above] = stack;
  const disposable =
    root?.name === 'index' &&
    above.length > 0 &&
    above.every((route) => DISPOSABLE_NUTRITION_ROUTES.has(route.name));

  const diary = `/(app)/nutrition?view=diary${date ? `&date=${date}` : ''}` as Href;
  router.navigate(diary);
  if (disposable) {
    router.dismissAll();
    // `navigate` pushed a second index and it was just popped: the original keeps its old `view`.
    router.navigate(diary);
  }
}
