import { router, Stack } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(app)/home';
import * as workoutsLayout from '@/app/(app)/workouts/_layout';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

// Real Expo Router: the History shortcut depends on how actions cross the tab and stack navigators.
jest.unmock('expo-router');
jest.unmock('expo-router/js-tabs');
jest.unmock('expo-status-bar');

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const Stub = () => <Text>stub</Text>;

const ROUTES = {
  _layout: () => (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <AuthProvider>
          <Stack />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  ),
  '(app)/_layout': () => (
    <Tabs>
      <Tabs.Screen name="home" />
      <Tabs.Screen name="workouts" />
    </Tabs>
  ),
  '(app)/home': HomeScreen,
  '(app)/workouts/_layout': workoutsLayout,
  '(app)/workouts/index': Stub,
  '(app)/workouts/exercises': Stub,
  '(app)/workouts/new': Stub,
  '(app)/workouts/[id]': Stub,
};

interface State {
  index?: number;
  routes: { name: string; state?: State }[];
}

describe('Home "History" shortcut', () => {
  const originalFetch = globalThis.fetch;

  beforeAll(() => {
    globalThis.fetch = jest.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  async function step(action: () => void) {
    await act(async () => action());
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
  }

  /** Route names of the Workouts stack, plus the focused one. */
  function workoutsStack(state: State | undefined) {
    let node = state;
    while (node) {
      const workouts = node.routes.find((route) => route.name === 'workouts');
      if (workouts?.state) {
        const { routes, index = 0 } = workouts.state;
        return { names: routes.map((route) => route.name), focused: routes[index].name };
      }
      node = node.routes[node.index ?? 0]?.state;
    }
    return undefined;
  }

  async function pressHistoryAfter(...hrefs: string[]) {
    const app = await renderRouter(ROUTES, { initialUrl: '/home' });
    if (hrefs.length > 0) {
      await step(() => router.navigate('/(app)/workouts'));
      for (const href of hrefs) {
        await step(() => router.push(href as never));
      }
      await step(() => router.navigate('/(app)/home'));
    }
    await fireEvent.press(screen.getByTestId('home-history-button'));
    await step(() => {});
    return workoutsStack(app.getRouterState() as State);
  }

  it.each([
    ['nothing yet', []],
    ['the catalog', ['/(app)/workouts/exercises']],
    ['a saved session', ['/(app)/workouts/sess-1']],
  ])('returns to the existing History with %s open', async (_label, hrefs) => {
    expect(await pressHistoryAfter(...hrefs)).toEqual({ names: ['index'], focused: 'index' });
  });

  it.each([
    ['the logger', '/(app)/workouts/new', 'new'],
    ['a fresh clone', '/(app)/workouts/sess-1?mode=edit', '[id]'],
    ['a session being edited', '/(app)/workouts/sess-1?editing=1', '[id]'],
  ])('keeps the draft under History with %s open', async (_label, href, name) => {
    expect(await pressHistoryAfter(href)).toEqual({
      names: ['index', name, 'index'],
      focused: 'index',
    });
  });
});
