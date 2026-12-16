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
        (route.name === '[id]' && !isDraft(route.params)),
    );

  router.navigate('/(app)/workouts' as Href);
  if (disposable) {
    router.dismissAll();
  }
}
