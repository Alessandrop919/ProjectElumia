import { act, renderHook } from '@testing-library/react-native';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { finishWorkout, markSaveUncertain, startLiveWorkout } from '../live-workout';
import { liveWorkoutStore, useLiveWorkout } from '../live-workout-store';

const NOW = 1_800_000_000_000;
const newWorkout = () => startLiveWorkout({ unitSystem: 'metric' }, NOW);
const saved = () => new File(Paths.cache, 'live-workout.json');

/** The store as after a restart of the app: empty memory, same device files. */
function restarted() {
  let store!: typeof liveWorkoutStore;
  let files!: typeof import('expo-file-system');
  const text = saved().exists ? saved().textSync() : null;
  jest.isolateModules(() => {
    files = jest.requireMock('expo-file-system');
    store = jest.requireActual<typeof import('../live-workout-store')>(
      '../live-workout-store',
    ).liveWorkoutStore;
  });
  if (text !== null) new files.File(files.Paths.cache, 'live-workout.json').writeSync(text);
  return store;
}

afterEach(() => {
  jest.restoreAllMocks();
  liveWorkoutStore.clear();
});

describe('liveWorkoutStore', () => {
  it('restores the workout and its latest change after a restart', () => {
    liveWorkoutStore.start('user-a', newWorkout());
    liveWorkoutStore.update(markSaveUncertain);

    expect(restarted().load('user-a')).toMatchObject({ startedAt: NOW, saveUncertain: true });
  });

  it('keeps the workout in progress when another one is started', () => {
    liveWorkoutStore.start('user-a', newWorkout());

    const second = liveWorkoutStore.start('user-a', { ...newWorkout(), title: 'Second' });

    expect(second.title).toBe('Workout');
  });

  it('keeps the workout when the system clears the cache of the running app', () => {
    const first = liveWorkoutStore.start('user-a', newWorkout());
    saved().delete();

    expect(liveWorkoutStore.start('user-a', { ...newWorkout(), title: 'Second' })).toBe(first);
  });

  it('cannot bring back a cleared workout when the file cannot be deleted', () => {
    liveWorkoutStore.start('user-a', newWorkout());
    jest.spyOn(File.prototype, 'delete').mockImplementation(() => {
      throw new Error('locked');
    });

    liveWorkoutStore.clear();

    expect(saved().textSync()).toBe('');
    expect(restarted().load('user-a')).toBeNull();
    expect(liveWorkoutStore.load('user-a')).toBeNull();
  });

  it('deletes the workout when another user loads', async () => {
    liveWorkoutStore.start('user-a', newWorkout());
    const { result } = await renderHook(() => useLiveWorkout('user-b'));
    expect(result.current).toBeNull();

    await act(() => void liveWorkoutStore.load('user-b'));

    expect(saved().exists).toBe(false);
    expect(liveWorkoutStore.load('user-a')).toBeNull();
  });

  it('deletes a stored text that cannot be read', () => {
    saved().create();
    saved().writeSync('{not json');

    expect(liveWorkoutStore.load('user-a')).toBeNull();
    expect(saved().exists).toBe(false);
  });

  it('keeps the workout in memory when a write fails, then writes the next change', () => {
    const write = jest.spyOn(File.prototype, 'writeSync').mockImplementation(() => {
      throw new Error('disk full');
    });

    liveWorkoutStore.start('user-a', newWorkout());
    liveWorkoutStore.update(markSaveUncertain);

    expect(liveWorkoutStore.load('user-a')).toMatchObject({ saveUncertain: true });

    write.mockRestore();
    liveWorkoutStore.update((workout) => finishWorkout(workout, NOW + 1000));
    expect(restarted().load('user-a')).toMatchObject({ finishedAt: NOW + 1000 });
  });

  it('gives the hook every change, and nothing after clear', async () => {
    const { result } = await renderHook(() => useLiveWorkout('user-a'));
    expect(result.current).toBeNull();

    await act(() => void liveWorkoutStore.start('user-a', newWorkout()));
    await act(() => liveWorkoutStore.update(markSaveUncertain));
    expect(result.current?.saveUncertain).toBe(true);

    await act(() => liveWorkoutStore.clear());
    expect(result.current).toBeNull();
    expect(saved().exists).toBe(false);
    liveWorkoutStore.update(markSaveUncertain);
    expect(saved().exists).toBe(false);
  });
});

describe('liveWorkoutStore on web', () => {
  const KEY = 'elumia.live-workout';
  let data: Map<string, string>;
  let webStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

  beforeEach(() => {
    data = new Map();
    webStorage = {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: webStorage });
    jest.replaceProperty(Platform, 'OS', 'web');
  });

  afterEach(() => {
    liveWorkoutStore.clear();
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('writes under its own key and removes it on clear', () => {
    liveWorkoutStore.start('user-a', newWorkout());
    expect([...data.keys()]).toEqual([KEY]);
    expect(liveWorkoutStore.load('user-a')).toMatchObject({ startedAt: NOW });

    liveWorkoutStore.clear();
    expect(data.size).toBe(0);
  });

  it('takes the workout written by another tab', () => {
    liveWorkoutStore.start('user-a', newWorkout());
    data.set(KEY, data.get(KEY)!.replace('"title":"Workout"', '"title":"Other tab"'));

    expect(liveWorkoutStore.start('user-a', newWorkout()).title).toBe('Other tab');
  });

  it('forgets a workout that another tab removed', () => {
    liveWorkoutStore.start('user-a', newWorkout());
    data.clear();

    expect(liveWorkoutStore.load('user-a')).toBeNull();
  });

  it('keeps the newer workout in memory after a failed write', () => {
    liveWorkoutStore.start('user-a', newWorkout());
    webStorage.setItem = () => {
      throw new Error('quota');
    };
    liveWorkoutStore.update(markSaveUncertain);

    expect(liveWorkoutStore.load('user-a')).toMatchObject({ saveUncertain: true });
  });

  it('keeps the workout in memory when the storage cannot be read', () => {
    liveWorkoutStore.start('user-a', newWorkout());
    webStorage.getItem = () => {
      throw new Error('blocked');
    };

    expect(liveWorkoutStore.load('user-a')).toMatchObject({ startedAt: NOW });
  });
});
