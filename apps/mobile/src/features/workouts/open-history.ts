import type { Href, useRouter } from 'expo-router';

interface TabsState {
  routes: readonly {
    name: string;
    state?: { routes: readonly { name: string; params?: object }[] };
  }[];
}

/**
 * Opens History from another tab, reusing the one already in the Workouts stack.
 *
 * `dismissTo` does nothing across tabs, so this navigates and then pops. An open logger or edit
 * would be lost by popping: there History is stacked on top and Back returns to the draft.
 */
export function openHistory(
  router: Pick<ReturnType<typeof useRouter>, 'navigate' | 'dismissAll'>,
  tabs: TabsState | undefined,
) {
  const stack = tabs?.routes.find((route) => route.name === 'workouts')?.state?.routes ?? [];
  const [root, ...above] = stack;
  const isDraft = (params: object | undefined) => {
    const { mode, editing } = (params ?? {}) as { mode?: string; editing?: string };
    return mode === 'edit' || editing === '1';
  };
  const disposable =
    root?.name === 'index' &&
    above.length > 0 &&
    above.every(
      (route) =>
        route.name === 'exercises' ||
        // The workout in progress is in its store, so popping the screen loses nothing.
        route.name === 'live' ||
        route.name === 'insights/[exerciseId]' ||
        route.name === 'templates/[id]/index' ||
        (route.name === '[id]' && !isDraft(route.params)),
    );

  const history = '/(app)/workouts?view=history' as Href;
  router.navigate(history);
  if (disposable) {
    router.dismissAll();
    // `navigate` pushed a second index and it was just popped: the original keeps its old `view`.
    router.navigate(history);
  }
}
