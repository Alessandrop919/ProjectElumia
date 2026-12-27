/**
 * The one workout in progress on this device, for one user. It is kept in memory and written
 * to the device on every change. Its values are never logged.
 *
 * Native uses a file in the cache folder, because `SecureStore` stops at 2048 bytes.
 * shortcut: two web tabs changing the same workout keep the last write; add a `storage`
 * listener if this is reported.
 */
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { deserializeLiveWorkout, type LiveWorkout, serializeLiveWorkout } from './live-workout';

const WEB_STORAGE_KEY = 'elumia.live-workout';
const FILE_NAME = 'live-workout.json';

const file = () => new File(Paths.cache, FILE_NAME);

/** Every call may throw: storage that is full, blocked, or missing. */
const storage = {
  read(): string | null {
    if (Platform.OS === 'web') return localStorage.getItem(WEB_STORAGE_KEY);
    const target = file();
    return target.exists ? target.textSync() : null;
  },
  write(content: string): void {
    if (Platform.OS === 'web') return localStorage.setItem(WEB_STORAGE_KEY, content);
    const target = file();
    if (!target.exists) target.create();
    target.writeSync(content);
  },
  remove(): void {
    if (Platform.OS === 'web') return localStorage.removeItem(WEB_STORAGE_KEY);
    const target = file();
    if (target.exists) target.delete();
  },
};

let current: { userId: string; workout: LiveWorkout } | null = null;
/** The last write failed, so memory is newer than the storage. */
let unsaved = false;
const listeners = new Set<() => void>();

function publish(next: typeof current): void {
  current = next;
  listeners.forEach((listener) => listener());
}

function persist(userId: string, workout: LiveWorkout): void {
  try {
    storage.write(serializeLiveWorkout(workout, userId));
    unsaved = false;
  } catch {
    unsaved = true;
  }
}

/** After a save or a discard, and on `Sign out`. */
function clear(): void {
  try {
    storage.remove();
  } catch {
    // An empty text is deleted on the next read, so a removed workout cannot come back.
    try {
      storage.write('');
    } catch {
      // Nothing left to try: the workout still leaves the memory.
    }
  }
  unsaved = false;
  publish(null);
}

/**
 * Reads the storage into memory at app open. On web it reads again later, for other tabs;
 * on native the memory wins, because the system may clear the cache folder while the app
 * runs. A read gives the rows new IDs, so consumers must take all of them from the returned
 * or subscribed workout. A stored text that is corrupt, of another version, or of another
 * user is deleted.
 */
function load(userId: string): LiveWorkout | null {
  if (current && current.userId !== userId) {
    unsaved = false;
    publish(null);
  }
  const kept = current?.workout ?? null;
  if (kept && (unsaved || Platform.OS !== 'web')) return kept;

  let text: string | null;
  try {
    text = storage.read();
  } catch {
    return kept;
  }
  const workout = text === null ? null : deserializeLiveWorkout(text, userId);
  if (!workout) {
    if (text !== null) clear();
    else publish(null);
    return null;
  }
  publish({ userId, workout });
  return workout;
}

/** Returns the workout already in progress, or else starts this one. */
function start(userId: string, workout: LiveWorkout): LiveWorkout {
  const existing = load(userId);
  if (existing) return existing;
  persist(userId, workout);
  publish({ userId, workout });
  return workout;
}

/** Applies a `live-workout` operation. Without a workout, or without a change, does nothing. */
function update(change: (workout: LiveWorkout) => LiveWorkout): void {
  if (!current) return;
  const workout = change(current.workout);
  if (workout === current.workout) return;
  persist(current.userId, workout);
  publish({ userId: current.userId, workout });
}

export const liveWorkoutStore = { load, start, update, clear };

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** This user's workout in memory; `load` or `start` puts it there. */
export function useLiveWorkout(userId: string | undefined): LiveWorkout | null {
  const read = () => (current && current.userId === userId ? current.workout : null);
  return useSyncExternalStore(subscribe, read, () => null);
}
