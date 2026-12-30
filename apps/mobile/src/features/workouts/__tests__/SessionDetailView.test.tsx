import type {
  ExerciseHistoryEntry,
  ExerciseHistoryResponse,
  WorkoutSessionDetailResponse,
  WorkoutSetResponse,
} from '@elumia/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Reanimated from 'react-native-reanimated';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import * as motion from '@/ui/motion';

import type { ExerciseTrendSectionProps } from '../ExerciseTrendSection';
import { SessionDetailView, type SessionDetailViewProps } from '../SessionDetailView';

jest.mock('expo-router', () => ({
  useSegments: () => ['(app)', 'workouts', '[id]'],
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(effect, [effect]);
  },
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

type Load = NonNullable<ExerciseTrendSectionProps['loadHistory']>;

const set = (id: string, values: Partial<WorkoutSetResponse> = {}): WorkoutSetResponse => ({
  id,
  exercise_id: 'bench',
  exercise_slug: null,
  exercise_name: 'Bench press',
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  entry_order: 0,
  set_number: 1,
  reps: 8,
  weight_kg: 60,
  duration_seconds: null,
  distance_km: null,
  rpe: null,
  is_pr: false,
  ...values,
});

const run = (id: string, values: Partial<WorkoutSetResponse> = {}) =>
  set(id, {
    exercise_id: 'run',
    exercise_name: 'Run',
    modality: 'cardio',
    muscle_group: 'cardio',
    equipment: 'cardio_machine',
    entry_order: 1,
    reps: null,
    weight_kg: null,
    duration_seconds: 1500,
    ...values,
  });

const PERFORMED_AT = new Date(2026, 11, 25, 8, 5).toISOString();

const session = (
  values: Partial<WorkoutSessionDetailResponse> = {},
): WorkoutSessionDetailResponse => ({
  id: 'session',
  title: 'Push day',
  // Local time, so the text does not depend on the time zone of the machine.
  performed_at: PERFORMED_AT,
  duration_seconds: 3600,
  notes: 'Felt good.',
  total_volume_kg: 480,
  total_distance_km: 5,
  pr_count: 2,
  template_id: null,
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
  // Out of order on purpose.
  sets: [
    run('r1', { distance_km: 5, is_pr: true }),
    set('b2', { set_number: 2, rpe: 9 }),
    set('b1', { is_pr: true }),
  ],
  ...values,
});

const historyEntry = (
  exerciseId: string,
  performedAt: string,
): ExerciseHistoryEntry => ({
  session_id: `hist-${exerciseId}`,
  session_title: 'Push day',
  performed_at: performedAt,
  is_record_event: exerciseId === 'bench',
  sets: [
    {
      set_id: `${exerciseId}-s1`,
      entry_order: 0,
      set_number: 1,
      reps: exerciseId === 'run' ? null : 8,
      weight_kg: exerciseId === 'run' ? null : 60,
      duration_seconds: exerciseId === 'run' ? 1500 : null,
      distance_km: exerciseId === 'run' ? 5 : null,
      rpe: null,
      is_best: true,
    },
  ],
});

const defaultLoadHistory: Load = async (exerciseId) => ({
  data: {
    items: [historyEntry(exerciseId, PERFORMED_AT)],
    total: 1,
    limit: 8,
    offset: 0,
    has_more: false,
  } satisfies ExerciseHistoryResponse,
});

const handlers = {
  onBack: jest.fn(),
  onEdit: jest.fn(),
  onDuplicate: jest.fn(),
  onDelete: jest.fn(),
  onSaveAsTemplate: jest.fn(),
  onOpenExercise: jest.fn(),
  onDismissMutationError: jest.fn(),
};

const viewTree = (props: Partial<SessionDetailViewProps> = {}) => (
  <GestureHandlerRootView>
    <ThemeProvider>
      <SessionDetailView
        session={session()}
        unitSystem="metric"
        loadHistory={defaultLoadHistory}
        {...handlers}
        {...props}
      />
    </ThemeProvider>
  </GestureHandlerRootView>
);

async function renderView(props: Partial<SessionDetailViewProps> = {}) {
  return render(viewTree(props));
}

const originalWindow = ReactNative.Dimensions.get('window');
const originalOS = ReactNative.Platform.OS;
const setWindowWidth = (width: number) =>
  ReactNative.Dimensions.set({ window: { ...originalWindow, width } });

const textOf = (testID: string) => screen.getByTestId(testID);
const styleOf = (testID: string) => ReactNative.StyleSheet.flatten(textOf(testID).props.style);
const starLightCalls = (spy: jest.SpyInstance) =>
  spy.mock.calls.filter(([toValue, kind]) => toValue === 1 && kind === 'selection');

function collectTestIds(node: ReturnType<typeof textOf>): string[] {
  const result: string[] = [];
  node.queryAll((child) => {
    if (typeof child.props?.testID === 'string') {
      result.push(child.props.testID);
    }
    return false;
  });
  return result;
}

describe('SessionDetailView', () => {
  let announce: jest.SpyInstance;
  let move: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    setWindowWidth(390);
    announce = jest
      .spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => {});
    announce.mockClear();
    move = jest.spyOn(motion, 'moveTo');
  });

  afterEach(() => {
    ReactNative.Platform.OS = originalOS;
    jest.restoreAllMocks();
  });

  afterAll(() => {
    ReactNative.Dimensions.set({ window: originalWindow });
  });

  it('shows overview first, then exercise cards with trends, notes, and no top set stars or banner', async () => {
    await renderView();

    expect(textOf('workout-detail-title')).toHaveTextContent('Push day');
    expect(textOf('session-overview-performed-at')).toHaveTextContent('2026-12-25 · 08:05');
    expect(textOf('session-overview-main-value')).toHaveTextContent('480 kg');
    expect(textOf('session-overview-duration')).toHaveTextContent('1:00:00');
    expect(textOf('session-overview-distance')).toHaveTextContent('5.00 km');
    expect(textOf('session-overview-records')).toHaveTextContent('★ 2 records');
    expect(textOf('workout-detail-notes')).toHaveTextContent('Felt good.');

    // No top SetStars and no record banner.
    expect(screen.queryByTestId('workout-detail-set-stars')).toBeNull();
    expect(screen.queryByTestId('workout-detail-pr-banner')).toBeNull();
    expect(screen.queryByTestId('workout-detail-pr-banner-tag')).toBeNull();
    expect(screen.queryByRole('img', { name: /sets done/ })).toBeNull();

    // Order in main column at narrow width: title -> overview -> notes -> exercise cards.
    const mainIds = collectTestIds(textOf('workout-detail-screen-main'));
    expect(mainIds.indexOf('workout-detail-title')).toBeLessThan(
      mainIds.indexOf('session-overview'),
    );
    expect(mainIds.indexOf('session-overview')).toBeLessThan(
      mainIds.indexOf('workout-detail-notes'),
    );
    expect(mainIds.indexOf('workout-detail-notes')).toBeLessThan(
      mainIds.indexOf('workout-detail-block-0'),
    );
    expect(mainIds.indexOf('workout-detail-block-0')).toBeLessThan(
      mainIds.indexOf('workout-detail-block-1'),
    );

    expect(textOf('workout-detail-block-0')).toHaveTextContent(/Bench press.*Strength · 2 sets/);
    expect(textOf('workout-detail-block-0-sets')).toHaveTextContent(
      '8 × 60 ★ · 8 × 60 kg RPE 9',
    );
    expect(textOf('workout-detail-block-0-pr')).toHaveTextContent('★ Record');
    expect(textOf('workout-detail-block-1')).toHaveTextContent(/Run.*Cardio · 1 set/);
    expect(textOf('workout-detail-block-1-sets')).toHaveTextContent('25:00 / 5.00 km ★');

    await waitFor(() => {
      expect(textOf('workout-detail-block-0-trend-chart')).toBeOnTheScreen();
      expect(textOf('workout-detail-block-1-trend-chart')).toBeOnTheScreen();
    });
  });

  it('keeps the exercise name and set count outside the insights link', async () => {
    await renderView();

    const link = textOf('workout-detail-block-0-link');
    expect(link).not.toHaveTextContent(/Bench press|Strength/);
    expect(screen.getByRole('header', { name: 'Bench press' })).toBeOnTheScreen();
    await fireEvent.press(textOf('workout-detail-block-0-name'));
    expect(handlers.onOpenExercise).toHaveBeenCalledWith('bench');
  });

  it('keeps an exercise that appears twice as two separate exercise sections, in entry order', async () => {
    await renderView({
      session: session({
        sets: [
          set('again', { entry_order: 2, weight_kg: 70 }),
          run('r1'),
          set('first', { entry_order: 0 }),
        ],
      }),
    });

    expect(textOf('workout-detail-block-0')).toHaveTextContent(/Bench press.*60 kg/);
    expect(textOf('workout-detail-block-1')).toHaveTextContent(/Run.*25:00/);
    expect(textOf('workout-detail-block-2')).toHaveTextContent(/Bench press.*70 kg/);
    expect(screen.queryByTestId('workout-detail-block-3')).toBeNull();
  });

  it('uses imperial units', async () => {
    await renderView({ unitSystem: 'imperial' });

    expect(textOf('session-overview-main-value')).toHaveTextContent('1,058 lb');
    expect(textOf('session-overview-distance')).toHaveTextContent('3.11 mi');
    expect(textOf('workout-detail-block-0-sets')).toHaveTextContent(
      '8 × 132.3 ★ · 8 × 132.3 lb RPE 9',
    );
  });

  it('handles a session with no sets, no notes, and no records', async () => {
    await renderView({
      session: session({
        sets: [],
        duration_seconds: null,
        notes: null,
        total_volume_kg: 0,
        total_distance_km: 0,
        pr_count: 0,
      }),
      justSaved: true,
    });

    expect(textOf('session-overview')).toBeOnTheScreen();
    for (const id of [
      'workout-detail-set-stars',
      'workout-detail-exercises',
      'workout-detail-block-0',
      'workout-detail-notes',
      'session-overview-records',
      'workout-detail-pr-banner',
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(textOf('workout-detail-edit-button')).toBeEnabled();
  });

  it.each([0, 1, 2])(
    'never renders a record banner after saving with pr_count=%i',
    async (prCount) => {
      await renderView({ session: session({ pr_count: prCount }), justSaved: true });

      expect(screen.queryByTestId('workout-detail-pr-banner')).toBeNull();
      expect(screen.queryByTestId('workout-detail-pr-banner-tag')).toBeNull();
      if (prCount > 0) {
        expect(textOf('session-overview-records')).toHaveTextContent(
          `★ ${prCount} ${prCount === 1 ? 'record' : 'records'}`,
        );
      } else {
        expect(screen.queryByTestId('session-overview-records')).toBeNull();
      }
    },
  );

  it('passes loadHistory down without calling fetch when provided', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const loadHistory = jest
      .fn<ReturnType<Load>, Parameters<Load>>()
      .mockImplementation(defaultLoadHistory);

    await renderView({ loadHistory });

    await waitFor(() => {
      expect(loadHistory).toHaveBeenCalledTimes(2);
    });
    expect(loadHistory).toHaveBeenNthCalledWith(1, 'bench', {
      limit: 8,
      offset: 0,
      until: PERFORMED_AT,
    });
    expect(loadHistory).toHaveBeenNthCalledWith(2, 'run', {
      limit: 8,
      offset: 0,
      until: PERFORMED_AT,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('reports back, the four actions, and the insights link', async () => {
    await renderView();

    for (const [id, handler] of [
      ['back-button', handlers.onBack],
      ['edit-button', handlers.onEdit],
      ['duplicate-button', handlers.onDuplicate],
      ['save-as-template-button', handlers.onSaveAsTemplate],
      ['delete-button', handlers.onDelete],
    ] as const) {
      await fireEvent.press(textOf(`workout-detail-${id}`));
      expect(handler).toHaveBeenCalledTimes(1);
    }
    await fireEvent.press(screen.getByRole('link', { name: 'Open insights for Run' }));
    expect(handlers.onOpenExercise).toHaveBeenCalledWith('run');
  });

  it('locks back and the actions while busy, and marks the duplicate in progress', async () => {
    await renderView({ busy: true, duplicating: true });

    for (const id of ['back', 'edit', 'duplicate', 'save-as-template', 'delete']) {
      expect(textOf(`workout-detail-${id}-button`)).toBeDisabled();
    }
    expect(textOf('workout-detail-duplicate-button')).toBeBusy();
  });

  it('shows a mutation error that can be dismissed', async () => {
    await renderView({ mutationError: 'Unable to delete workout.' });

    expect(textOf('workout-detail-mutation-error-message')).toHaveTextContent(
      'Unable to delete workout.',
    );
    await fireEvent.press(textOf('workout-detail-mutation-error-dismiss'));
    expect(handlers.onDismissMutationError).toHaveBeenCalledTimes(1);
  });

  it.each([
    [390, 'main'],
    [959, 'main'],
    [960, 'side'],
    [1280, 'side'],
  ])('at %ipx puts the overview and notes in the %s column', async (width, column) => {
    setWindowWidth(width);
    await renderView();

    const countIn = (containerId: string, targetId: string) =>
      textOf(containerId).queryAll((node) => node.props.testID === targetId).length;

    expect(countIn(`workout-detail-screen-${column}`, 'session-overview')).toBe(1);
    expect(countIn(`workout-detail-screen-${column}`, 'workout-detail-notes')).toBe(1);
    expect(screen.getAllByTestId('session-overview')).toHaveLength(1);
    expect(screen.getAllByTestId('workout-detail-notes')).toHaveLength(1);

    // Exercise sections always stay in main.
    expect(countIn('workout-detail-screen-main', 'workout-detail-block-0')).toBe(1);
    // Actions always stay in side.
    expect(countIn('workout-detail-screen-side', 'workout-detail-read-footer')).toBe(1);
  });

  it.each([
    [1, [set('b1', { is_pr: true }), set('b2', { set_number: 2 })], 3, '1 new personal record'],
    [
      2,
      [
        run('r1', { distance_km: 5, is_pr: true }),
        set('b2', { set_number: 2, rpe: 9 }),
        set('b1', { is_pr: true }),
      ],
      5,
      '2 new personal records',
    ],
  ])(
    'lights up record stars once and announces politely once on iOS after saving with pr_count=%i',
    async (prCount, sets, expectedStarCount, expectedAnnouncement) => {
      ReactNative.Platform.OS = 'ios';
      const data = session({ pr_count: prCount, sets });
      const { rerender } = await renderView({ session: data, justSaved: true });

      const starIds = [
        'session-overview-records-star',
        'workout-detail-block-0-pr-star',
        'workout-detail-block-0-set-pr-0',
        ...(prCount > 1
          ? ['workout-detail-block-1-pr-star', 'workout-detail-block-1-set-pr-0']
          : []),
      ];

      for (const id of starIds) {
        expect(styleOf(id).opacity).toBe(1);
        expect(styleOf(id).transform).toEqual([{ scale: 1 }]);
      }
      expect(starLightCalls(move)).toHaveLength(expectedStarCount);
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(expectedAnnouncement, { queue: true });
      expect(textOf('workout-detail-records-announcement')).toHaveTextContent(expectedAnnouncement);

      // Subsequent re-renders keep stars lit and do not animate or announce again.
      await rerender(viewTree({ session: data, justSaved: true, busy: true }));
      for (const id of starIds) {
        expect(styleOf(id).opacity).toBe(1);
        expect(styleOf(id).transform).toEqual([{ scale: 1 }]);
      }
      expect(starLightCalls(move)).toHaveLength(expectedStarCount);
      expect(announce).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['android', 'web'] as const)(
    'populates the polite live region without native iOS announcement on %s after saving',
    async (os) => {
      ReactNative.Platform.OS = os;
      await renderView({ justSaved: true });

      expect(textOf('workout-detail-records-announcement-region')).toHaveProp('role', 'status');
      expect(textOf('workout-detail-records-announcement-region')).toHaveProp(
        'aria-live',
        'polite',
      );
      expect(textOf('workout-detail-records-announcement')).toHaveTextContent(
        '2 new personal records',
      );
      expect(announce).not.toHaveBeenCalled();
    },
  );

  it.each([false, undefined])(
    'shows stars lit immediately with no motion and no announcement when justSaved=%s',
    async (justSaved) => {
      ReactNative.Platform.OS = 'ios';
      await renderView({ justSaved });

      for (const id of [
        'session-overview-records-star',
        'workout-detail-block-0-pr-star',
        'workout-detail-block-0-set-pr-0',
        'workout-detail-block-1-pr-star',
        'workout-detail-block-1-set-pr-0',
      ]) {
        expect(styleOf(id).opacity).toBe(1);
        expect(styleOf(id).transform).toEqual([{ scale: 1 }]);
      }
      expect(starLightCalls(move)).toHaveLength(0);
      expect(announce).not.toHaveBeenCalled();
      expect(textOf('workout-detail-records-announcement')).toHaveTextContent('');
    },
  );

  it('animates no stars and makes no announcement when pr_count=0 even with justSaved=true', async () => {
    ReactNative.Platform.OS = 'ios';
    await renderView({
      justSaved: true,
      session: session({
        pr_count: 0,
        sets: [set('b1', { is_pr: false }), run('r1', { is_pr: false })],
      }),
    });

    expect(screen.queryByTestId('session-overview-records-star')).toBeNull();
    expect(screen.queryByTestId('workout-detail-block-0-pr-star')).toBeNull();
    expect(screen.queryByTestId('workout-detail-block-0-set-pr-0')).toBeNull();
    expect(starLightCalls(move)).toHaveLength(0);
    expect(announce).not.toHaveBeenCalled();
    expect(textOf('workout-detail-records-announcement')).toHaveTextContent('');
  });

  it('shows stars lit immediately with no motion when reduced motion is enabled, while still announcing once', async () => {
    ReactNative.Platform.OS = 'ios';
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await renderView({ justSaved: true });

    for (const id of [
      'session-overview-records-star',
      'workout-detail-block-0-pr-star',
      'workout-detail-block-0-set-pr-0',
      'workout-detail-block-1-pr-star',
      'workout-detail-block-1-set-pr-0',
    ]) {
      expect(styleOf(id).opacity).toBe(1);
      expect(styleOf(id).transform).toEqual([{ scale: 1 }]);
    }
    expect(starLightCalls(move)).toHaveLength(0);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('2 new personal records', { queue: true });
    expect(textOf('workout-detail-records-announcement')).toHaveTextContent(
      '2 new personal records',
    );
  });
});
