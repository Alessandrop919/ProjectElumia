import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import { Platform } from 'react-native';

import AppGroupLayout from '@/app/(app)/_layout';
import LiveWorkoutScreen from '@/app/(app)/workouts/live';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import {
  completeSet,
  type LiveWorkout,
  markSaveUncertain,
  serializeLiveWorkout,
  startLiveWorkout,
} from '@/features/workouts/live-workout';
import { liveWorkoutStore } from '@/features/workouts/live-workout-store';

const mockAuth: { me: null; session: { user: { id: string } } | null } = {
  me: null,
  session: null,
};
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => mockAuth }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('react').useEffect(effect, [effect]),
  useRouter: jest.fn(),
  useSegments: () => ['(app)', 'workouts', 'live'],
}));
jest.mock('expo-router/js-tabs', () => ({ Tabs: Object.assign(() => null, { Screen: () => null }) }));
jest.mock('@/ui/shell/QuickLogSheet', () => ({ QuickLogSheet: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const USER = 'user-a';
const file = () => new File(Paths.cache, 'live-workout.json');
const stored = () => (file().exists ? JSON.parse(file().textSync()).workout : null);

const router = {
  replace: jest.fn(),
  dismissTo: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
};
(useRouter as jest.Mock).mockReturnValue(router);

/** A start time per test: the save state is kept by it. */
let startedAt = 1_700_000_000_000;

/** A template start with its only set completed. */
function newWorkout(): LiveWorkout {
  const workout = startLiveWorkout(
    {
      unitSystem: 'metric',
      template: {
        id: 'tpl-1',
        name: 'Push day',
        created_at: '2026-12-25T08:00:00Z',
        updated_at: '2026-12-25T08:00:00Z',
        exercises: [
          {
            exercise_id: 'bench',
            exercise_slug: null,
            exercise_name: 'Bench press',
            modality: 'strength',
            muscle_group: 'chest',
            equipment: 'barbell',
            sets: [
              {
                target_reps_min: 8,
                target_reps_max: 8,
                target_duration_seconds: null,
                target_distance_km: null,
                suggested_weight_kg: 60,
              },
            ],
          },
        ],
      },
    },
    startedAt,
  );
  const [block] = workout.blocks;
  const sets = block.sets.map((row) => ({ ...row, repsInput: '8' }));
  return completeSet({ ...workout, blocks: [{ ...block, sets }] }, sets[0].localId, startedAt);
}

type Reply = { status: number; body?: unknown } | 'lost';
const requests: { method: string; url: URL; body: Record<string, unknown> | null }[] = [];
let replies: (Reply | Promise<Reply>)[] = [];
const originalFetch = globalThis.fetch;

const session = (id: string, at: number) => ({ id, performed_at: new Date(at).toISOString() });
const list = (items: object[], hasMore = false): Reply => ({
  status: 200,
  body: { items, has_more: hasMore, total: items.length, limit: 100, offset: 0 },
});
const CREATED: Reply = { status: 201, body: { id: 's-new' } };
const failure = (status: number): Reply => ({
  status,
  body: { error: { code: 'x', message: `Failed with ${status}` } },
});

beforeAll(() => {
  globalThis.fetch = jest.fn(async (input: Request) => {
    const text = await input.clone().text();
    requests.push({
      method: input.method,
      url: new URL(input.url),
      body: text ? JSON.parse(text) : null,
    });
    const reply = await replies.shift();
    if (!reply || reply === 'lost') throw new TypeError('Network request failed');
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = originalFetch;
});

beforeEach(() => {
  jest.clearAllMocks();
  liveWorkoutStore.clear();
  requests.length = 0;
  replies = [];
  startedAt += 60_000;
  mockAuth.session = { user: { id: USER } };
});

const ui = (
  <ThemeProvider>
    <LiveWorkoutScreen />
  </ThemeProvider>
);

async function open(workout: LiveWorkout = newWorkout()) {
  liveWorkoutStore.start(USER, workout);
  return render(ui);
}

const flush = () => act(async () => void (await new Promise<void>((done) => setImmediate(() => done()))));

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  for (let i = 0; i < 5; i++) await flush();
}

const finish = () => press('live-workout-finish-button');
const methods = () => requests.map((request) => request.method);
const banner = () => screen.queryByTestId('live-workout-error-banner-message');

function held() {
  let resolve!: (reply: Reply) => void;
  const promise = new Promise<Reply>((done) => (resolve = done));
  return { promise, resolve };
}

it('restores the stored workout on a cold start instead of leaving', async () => {
  // Only the device holds it: nothing has been loaded into memory.
  file().writeSync(serializeLiveWorkout(newWorkout(), USER));

  await render(ui);

  expect(screen.getByTestId('live-workout-set-count')).toHaveTextContent('1 of 1 set');
  expect(router.dismissTo).not.toHaveBeenCalled();
});

it('goes to Workouts without a workout', async () => {
  await render(ui);

  expect(router.dismissTo).toHaveBeenCalledWith('/(app)/workouts');
});

it('waits for the user before deciding that there is no workout', async () => {
  mockAuth.session = null;

  await render(ui);

  expect(router.dismissTo).not.toHaveBeenCalled();
});

it('loads the workout at app open, from the layout', async () => {
  const load = jest.spyOn(liveWorkoutStore, 'load');

  await render(
    <ThemeProvider>
      <AppGroupLayout />
    </ThemeProvider>,
  );

  expect(load).toHaveBeenCalledWith(USER);
  load.mockRestore();
});

it('saves, moves to the session, and only then clears the workout', async () => {
  let storedAtMove: unknown;
  router.replace.mockImplementationOnce(() => (storedAtMove = stored()));
  replies = [CREATED];
  await open();

  await finish();

  expect(methods()).toEqual(['POST']);
  expect(requests[0].body).toMatchObject({
    template_id: 'tpl-1',
    performed_at: new Date(startedAt).toISOString(),
  });
  expect(router.replace).toHaveBeenCalledWith('/(app)/workouts/s-new?saved=1');
  expect(storedAtMove).not.toBeNull();
  expect(stored()).toBeNull();
  expect(router.dismissTo).not.toHaveBeenCalled();
});

it('sends one request for two presses, also from a screen opened again during the save', async () => {
  const reply = held();
  replies = [reply.promise];
  const first = await open();
  await finish();
  await finish();

  await first.unmount();
  await render(ui);
  expect(screen.getByTestId('live-workout-finish-button')).toBeDisabled();
  await finish();
  expect(methods()).toEqual(['POST']);

  await act(async () => reply.resolve(CREATED));
  await flush();

  expect(router.replace).toHaveBeenCalledTimes(1);
  expect(stored()).toBeNull();
});

it('clears the saved workout without moving when the screen was left', async () => {
  const reply = held();
  replies = [reply.promise];
  const view = await open();
  await finish();
  await view.unmount();

  await act(async () => reply.resolve(CREATED));
  await flush();

  expect(stored()).toBeNull();
  expect(router.replace).not.toHaveBeenCalled();
});

it('updates the session of a lost reply instead of creating a second one', async () => {
  replies = ['lost'];
  await open();
  await finish();

  expect(banner()).toHaveTextContent('Network request failed');
  expect(stored()).toMatchObject({ saveUncertain: true, completedSetIds: [expect.any(String)] });

  replies = [list([session('s-old', startedAt)]), { status: 200, body: { id: 's-old' } }];
  await finish();

  expect(methods()).toEqual(['POST', 'GET', 'PUT']);
  expect(requests[1].url.searchParams.get('limit')).toBe('100');
  expect(requests[2].url.pathname).toBe('/v1/workouts/s-old');
  expect(requests[2].body).not.toHaveProperty('template_id');
  expect(requests[2].body).toHaveProperty('performed_at', new Date(startedAt).toISOString());
  expect(router.replace).toHaveBeenCalledWith('/(app)/workouts/s-old?saved=1');
});

it.each([-1, 1])('creates when the only session starts %i ms away', async (offset) => {
  replies = [list([session('other', startedAt + offset)]), CREATED];
  await open(markSaveUncertain(newWorkout()));

  await finish();

  expect(methods()).toEqual(['GET', 'POST']);
});

it('reads the next page while every session is newer', async () => {
  replies = [
    list([session('newer', startedAt + 1)], true),
    list([session('s-old', startedAt)], true),
    { status: 200, body: { id: 's-old' } },
  ];
  await open(markSaveUncertain(newWorkout()));

  await finish();

  expect(methods()).toEqual(['GET', 'GET', 'PUT']);
  expect(requests[1].url.searchParams.get('offset')).toBe('1');
});

it('stops the search at a session older than the start', async () => {
  replies = [list([session('older', startedAt - 1)], true), CREATED];
  await open(markSaveUncertain(newWorkout()));

  await finish();

  expect(methods()).toEqual(['GET', 'POST']);
});

it.each([401, 500])('sends nothing when the search fails with %i', async (status) => {
  replies = [failure(status)];
  await open(markSaveUncertain(newWorkout()));

  await finish();

  expect(methods()).toEqual(['GET']);
  expect(stored()).toMatchObject({ saveUncertain: true });
});

it.each([
  [400, false],
  [422, false],
  [499, false],
  [500, true],
  [503, true],
])('after a %i reply remembers an uncertain save: %s', async (status, uncertain) => {
  replies = [failure(status)];
  await open();

  await finish();

  expect(banner()).toHaveTextContent(`Failed with ${status}`);
  expect(stored()).toMatchObject({ saveUncertain: uncertain });
});

it('stays uncertain when a retry is refused', async () => {
  replies = [list([]), failure(422)];
  await open(markSaveUncertain(newWorkout()));

  await finish();

  expect(stored()).toMatchObject({ saveUncertain: true });
});

it('keeps the workout after a 401, without an error', async () => {
  replies = [failure(401)];
  await open();

  await finish();

  expect(stored()).toMatchObject({ startedAt, saveUncertain: false });
  expect(banner()).toBeNull();
  expect(router.replace).not.toHaveBeenCalled();
});

it('clears the error on dismiss and when a new save starts', async () => {
  replies = [failure(422), failure(422)];
  await open();
  await finish();
  await press('live-workout-error-banner-dismiss');
  expect(banner()).toBeNull();
  await finish();
  expect(banner()).not.toBeNull();

  const reply = held();
  replies = [reply.promise];
  await finish();

  expect(banner()).toBeNull();
  await act(async () => reply.resolve(CREATED));
  await flush();
});

it('discards only after a confirmation', async () => {
  await open();
  await press('live-workout-discard-button');
  await press('live-workout-discard-cancel');
  expect(stored()).not.toBeNull();

  await press('live-workout-discard-button');
  await press('live-workout-discard-confirm');

  expect(stored()).toBeNull();
  expect(router.dismissTo).toHaveBeenCalledTimes(1);
  expect(router.dismissTo).toHaveBeenCalledWith('/(app)/workouts');
});

it('goes back without discarding', async () => {
  await open();

  await press('live-workout-back-button');

  expect(router.back).toHaveBeenCalled();
  expect(stored()).not.toBeNull();
});

/** What another part of the app does to the store while a request is held. */
async function replaceWorkout(next?: LiveWorkout) {
  await act(async () => {
    liveWorkoutStore.clear();
    if (next) liveWorkoutStore.start(USER, next);
  });
}

it('sends nothing more when the workout is gone once the search answers', async () => {
  const search = held();
  replies = [search.promise];
  await open(markSaveUncertain(newWorkout()));
  await finish();

  await replaceWorkout();
  await act(async () => search.resolve(list([])));
  await flush();

  expect(methods()).toEqual(['GET']);
});

it('leaves a newer workout alone when an older save succeeds', async () => {
  const reply = held();
  replies = [reply.promise];
  await open();
  await finish();

  startedAt += 1;
  await replaceWorkout(newWorkout());
  await act(async () => reply.resolve(CREATED));
  await flush();

  expect(stored()).toMatchObject({ startedAt, saveUncertain: false });
  expect(router.replace).not.toHaveBeenCalled();
});

it('keeps a newer save locked when an older one settles late', async () => {
  const older = held();
  const newer = held();
  replies = [older.promise, newer.promise];
  const view = await open();
  await finish();
  await view.unmount();

  startedAt += 1;
  await replaceWorkout(newWorkout());
  await render(ui);
  await finish();
  await act(async () => older.resolve(failure(422)));
  await flush();

  expect(screen.getByTestId('live-workout-finish-button')).toBeDisabled();
  expect(banner()).toBeNull();
  await finish();
  expect(methods()).toEqual(['POST', 'POST']);
  await act(async () => newer.resolve(CREATED));
  await flush();
});

it('on web, drops a workout that another tab saved, without sending it', async () => {
  const items = new Map<string, string>();
  const listeners = new Set<(event: { key: string }) => void>();
  jest.replaceProperty(Platform, 'OS', 'web');
  const storage = jest.spyOn(globalThis, 'localStorage', 'get').mockReturnValue({
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  } as Storage);
  const { addEventListener, removeEventListener } = window;
  window.addEventListener = ((_: string, listener: never) => listeners.add(listener)) as never;
  window.removeEventListener = ((_: string, listener: never) => listeners.delete(listener)) as never;
  liveWorkoutStore.start(USER, newWorkout());
  const view = await render(
    <ThemeProvider>
      <AppGroupLayout />
      <LiveWorkoutScreen />
    </ThemeProvider>,
  );

  await act(async () => {
    items.clear();
    listeners.forEach((listener) => listener({ key: 'elumia.live-workout' }));
  });

  expect(screen.queryByTestId('live-workout-finish-button')).toBeNull();
  expect(router.dismissTo).toHaveBeenCalledWith('/(app)/workouts');
  expect(items.size).toBe(0);
  expect(requests).toHaveLength(0);

  await view.unmount();
  expect(listeners.size).toBe(0);
  Object.assign(window, { addEventListener, removeEventListener });
  liveWorkoutStore.clear();
  storage.mockRestore();
  jest.restoreAllMocks();
});
