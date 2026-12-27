import {
  createWorkout,
  listWorkouts,
  updateWorkout,
  type WorkoutSessionCreateRequest,
} from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useSyncExternalStore } from 'react';

import { useAuth } from '@/features/auth/AuthProvider';
import { type LiveWorkout, markSaveUncertain } from '@/features/workouts/live-workout';
import { liveWorkoutStore, useLiveWorkout } from '@/features/workouts/live-workout-store';
import { LiveWorkoutView } from '@/features/workouts/LiveWorkoutView';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';

const SAVE_ERROR = 'Unable to save workout. Check your connection and try again.';
const SEARCH_PAGE_SIZE = 100;

// The save is kept outside the screen: Android Back or a swipe can leave while it runs, and
// the screen opened again must not send a second request.
/** `startedAt` says which workout this belongs to. */
let saveState: { startedAt: number; saving: boolean; error: string | null } | null = null;
const listeners = new Set<() => void>();
/** Set while this screen is focused: moves it to the saved session. */
let showSaved: ((sessionId: string) => void) | null = null;

function publish(next: typeof saveState) {
  saveState = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const readSaveState = () => saveState;

/** Changes the stored workout only if it is still the one that started then. */
function updateSame(startedAt: number, change: (workout: LiveWorkout) => LiveWorkout) {
  let found = false;
  liveWorkoutStore.update((workout) => {
    found = workout.startedAt === startedAt;
    return found ? change(workout) : workout;
  });
  return found;
}

/** Looks for a session with this start time. The list is newest first. */
async function findSession(startedAt: number) {
  let offset = 0;
  for (;;) {
    const result = await listWorkouts({
      client: apiClient,
      query: { limit: SEARCH_PAGE_SIZE, offset },
    });
    if (!result.data) {
      return { failed: result, id: undefined };
    }
    const { items, has_more: hasMore } = result.data;
    const match = items.find((item) => Date.parse(item.performed_at) === startedAt);
    const passed = items.some((item) => Date.parse(item.performed_at) < startedAt);
    if (match || passed || !hasMore || items.length === 0) {
      return { failed: undefined, id: match?.id };
    }
    offset += items.length;
  }
}

/** `null` when there is nothing left to save. */
async function send(workout: LiveWorkout, payload: WorkoutSessionCreateRequest) {
  const { startedAt, saveUncertain } = workout;
  let existingId: string | undefined;
  if (saveUncertain) {
    const search = await findSession(startedAt);
    if (search.failed) {
      return search.failed;
    }
    existingId = search.id;
  }

  // Marked before sending, so a reply lost with a closed app is remembered too.
  if (!updateSame(startedAt, markSaveUncertain)) {
    return null;
  }
  // An update cannot change the origin template.
  const update = { ...payload };
  delete update.template_id;
  const result = existingId
    ? await updateWorkout({ client: apiClient, path: { session_id: existingId }, body: update })
    : await createWorkout({ client: apiClient, body: payload });

  const status = result.response?.status ?? 0;
  // A `4xx` saved nothing; it says nothing about an earlier attempt.
  if (!saveUncertain && status >= 400 && status < 500) {
    updateSame(startedAt, (current) => ({ ...current, saveUncertain: false }));
  }
  return result;
}

async function save(workout: LiveWorkout, payload: WorkoutSessionCreateRequest) {
  const { startedAt } = workout;
  if (saveState?.startedAt === startedAt && saveState.saving) {
    return;
  }
  publish({ startedAt, saving: true, error: null });
  let error: string | null = null;
  try {
    const result = await send(workout, payload);
    if (result?.data) {
      const sessionId = result.data.id;
      // The screen moves first, then the workout is cleared.
      if (updateSame(startedAt, (current) => current)) {
        showSaved?.(sessionId);
        liveWorkoutStore.clear();
      }
    } else if (result && result.response?.status !== 401) {
      error = parseApiError(result.error, SAVE_ERROR).message;
    }
  } catch (err) {
    error = parseApiError(err, SAVE_ERROR).message;
  }
  // A save that settles late must not unlock or relabel a newer one.
  if (saveState?.startedAt === startedAt) {
    publish({ startedAt, saving: false, error });
  }
}

export default function LiveWorkoutScreen() {
  const router = useRouter();
  const userId = useAuth().session?.user.id;
  const workout = useLiveWorkout(userId);
  const state = useSyncExternalStore(subscribe, readSaveState, readSaveState);
  const current = state && state.startedAt === workout?.startedAt ? state : null;
  const leavingRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      showSaved = (sessionId) => {
        leavingRef.current = true;
        router.replace(`/(app)/workouts/${sessionId}?saved=1` as Href);
      };
      return () => {
        showSaved = null;
      };
    }, [router]),
  );

  // Loads before deciding: on a cold start this runs before the layout's own load.
  useFocusEffect(
    useCallback(() => {
      if (userId && !workout && !leavingRef.current && !liveWorkoutStore.load(userId)) {
        router.dismissTo('/(app)/workouts' as Href);
      }
    }, [router, userId, workout]),
  );

  if (!workout) {
    return null;
  }

  return (
    <LiveWorkoutView
      workout={workout}
      onChange={liveWorkoutStore.update}
      saving={current?.saving}
      error={current?.error}
      onDismissError={() => {
        if (current) publish({ ...current, error: null });
      }}
      onFinish={(payload) => save(workout, payload)}
      onDiscard={() => {
        leavingRef.current = true;
        publish(null);
        liveWorkoutStore.clear();
        router.dismissTo('/(app)/workouts' as Href);
      }}
      onBack={() =>
        router.canGoBack() ? router.back() : router.dismissTo('/(app)/workouts' as Href)
      }
    />
  );
}
