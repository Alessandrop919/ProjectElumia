import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import {
  applySavedMealQuick,
  copySlotEntriesToDate,
  loadQuickLogData,
  undoDiaryEntries,
} from '@/features/nutrition/quick-log-actions';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { startLiveWorkout } from '@/features/workouts/live-workout';
import { liveWorkoutStore } from '@/features/workouts/live-workout-store';
import { quickLogMoment, QuickLogSheet } from '@/ui/shell/QuickLogSheet';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

const mockAuth = {
  session: { user: { id: 'u1' } },
  me: { profile: { unit_system: 'imperial' } },
};
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => mockAuth }));

jest.mock('@/features/nutrition/quick-log-actions', () => ({
  loadQuickLogData: jest.fn(),
  copySlotEntriesToDate: jest.fn(),
  applySavedMealQuick: jest.fn(),
  undoDiaryEntries: jest.fn(),
}));

const mockShowToast = jest.fn();
jest.mock('@/ui/primitives/Toast', () => ({ useToast: () => mockShowToast }));

/** While `open` is true the modal is still on screen, as during the web and iOS dismissal. */
const mockModal = { open: false };
jest.mock('@/ui/primitives/BottomSheet', () => {
  const { BottomSheet } = jest.requireActual('@/ui/primitives/BottomSheet');
  return {
    BottomSheet: (props: { visible: boolean }) => (
      <BottomSheet {...props} visible={props.visible || mockModal.open} />
    ),
  };
});

const navigate = router.navigate as jest.Mock;
const onClose = jest.fn();
const load = loadQuickLogData as jest.Mock;
const copy = copySlotEntriesToDate as jest.Mock;
const apply = applySavedMealQuick as jest.Mock;
const undo = undoDiaryEntries as jest.Mock;

const MEAL = { id: 'm1', name: 'Oats bowl', item_count: 2, totals: { calories_kcal: 420 } };
const ENTRIES = [{ id: 'y1' }, { id: 'y2' }];

/** Yesterday has two breakfast entries and an empty lunch. */
const DATA = {
  unauthorized: false,
  yesterday: {
    slots: [
      { meal_slot: 'breakfast', entries: ENTRIES },
      { meal_slot: 'lunch', entries: [] },
    ],
  },
  savedMeals: [MEAL],
};

const sheet = (visible: boolean, timeZone: string | null = 'UTC') => (
  <ThemeProvider>
    <QuickLogSheet testID="q" visible={visible} onClose={onClose} timeZone={timeZone} />
  </ThemeProvider>
);

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
/** Lets the loads and writes, which are resolved promises, reach the screen. */
const settle = () => act(async () => {});

async function open(timeZone = 'UTC') {
  const view = await render(sheet(true, timeZone));
  await settle();
  return view;
}

describe('quickLogMoment', () => {
  it.each([
    ['00:00', 'snacks'],
    ['04:59', 'snacks'],
    ['05:00', 'breakfast'],
    ['10:59', 'breakfast'],
    ['11:00', 'lunch'],
    ['15:59', 'lunch'],
    ['16:00', 'snacks'],
    ['17:59', 'snacks'],
    ['18:00', 'dinner'],
    ['22:59', 'dinner'],
    ['23:00', 'snacks'],
  ])('at %s picks %s', (time, slot) => {
    expect(quickLogMoment(new Date(`2026-12-25T${time}:00Z`), 'UTC')).toEqual({
      date: '2026-12-25',
      slot,
    });
  });

  it.each([
    ['Asia/Tokyo', '2026-12-26', 'breakfast'],
    ['America/New_York', '2026-12-25', 'lunch'],
    ['Asia/Kolkata', '2026-12-26', 'snacks'],
  ])('takes the day and the hour of %s', (timeZone, date, slot) => {
    expect(quickLogMoment(new Date('2026-12-25T20:30:00Z'), timeZone)).toEqual({ date, slot });
  });

  it.each([undefined, null, '', 'Mars/Olympus'])(
    'falls back to the device for the time zone %j',
    (timeZone) => {
      // Built from local parts, so the result does not depend on where the test runs.
      expect(quickLogMoment(new Date(2026, 0, 2, 18, 0), timeZone)).toEqual({
        date: '2026-01-02',
        slot: 'dinner',
      });
    },
  );
});

describe('QuickLogSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    liveWorkoutStore.clear();
    mockModal.open = false;
    jest.useFakeTimers({ now: new Date('2026-12-25T20:30:00Z') });
    load.mockResolvedValue(DATA);
    copy.mockResolvedValue({ status: 'success', entryIds: ['n1', 'n2'] });
    apply.mockResolvedValue({ status: 'success', entryIds: ['n1', 'n2'] });
    undo.mockResolvedValue({ status: 'success', entryIds: ['n1', 'n2'] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ['q-food', '/(app)/nutrition/lookup?date=2026-12-26&slot=breakfast'],
    ['q-scan', '/(app)/nutrition/scanner?date=2026-12-26&slot=breakfast'],
    ['q-workout', '/(app)/workouts/live'],
  ])('after %s, opens %s only once the modal is gone', async (button, href) => {
    const view = await render(sheet(true, 'Asia/Tokyo'));
    if (button === 'q-workout') await press('q-mode-workout');
    mockModal.open = true;

    await fireEvent.press(screen.getByTestId(button));
    expect(onClose).toHaveBeenCalledTimes(1);
    await view.rerender(sheet(false, 'Asia/Tokyo'));
    expect(navigate).not.toHaveBeenCalled();

    mockModal.open = false;
    await view.rerender(sheet(false, 'Asia/Tokyo'));
    expect(navigate.mock.calls).toEqual([[href, { withAnchor: true }]]);
  });

  const stored = () => liveWorkoutStore.load('u1');
  const openWorkoutMode = async () => {
    const view = await render(sheet(true));
    await press('q-mode-workout');
    return view;
  };

  it('starts an empty workout once the sheet has closed, and only once', async () => {
    const view = await openWorkoutMode();
    mockModal.open = true;

    expect(screen.getByRole('button', { name: 'Start workout' })).toBeTruthy();
    await press('q-workout');
    await press('q-workout');
    await view.rerender(sheet(false));
    expect(stored()).toBeNull();

    jest.setSystemTime(new Date('2026-12-25T20:30:05Z'));
    mockModal.open = false;
    await view.rerender(sheet(false));

    expect(stored()).toMatchObject({
      title: 'Workout',
      templateId: null,
      unitSystem: 'imperial',
      startedAt: Date.parse('2026-12-25T20:30:05Z'),
    });
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('returns to the workout in progress without replacing it', async () => {
    liveWorkoutStore.start('u1', startLiveWorkout({ unitSystem: 'metric' }, 1000));
    const view = await openWorkoutMode();

    expect(screen.getByRole('button', { name: 'Return to workout' })).toBeTruthy();
    await press('q-workout');
    await view.rerender(sheet(false));

    expect(stored()).toMatchObject({ unitSystem: 'metric', startedAt: 1000 });
    expect(navigate.mock.calls).toEqual([['/(app)/workouts/live', { withAnchor: true }]]);
  });

  it('starts no workout when it is removed while closing', async () => {
    const view = await openWorkoutMode();
    mockModal.open = true;

    await press('q-workout');
    await view.unmount();

    expect(stored()).toBeNull();
  });

  it('keeps the first choice when two are pressed', async () => {
    const view = await render(sheet(true));

    await fireEvent.press(screen.getByTestId('q-food'));
    await fireEvent.press(screen.getByTestId('q-scan'));
    await fireEvent.press(screen.getByTestId('q-meal-m1'));
    await view.rerender(sheet(false));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(apply).not.toHaveBeenCalled();
    expect(navigate.mock.calls).toEqual([
      ['/(app)/nutrition/lookup?date=2026-12-25&slot=dinner', { withAnchor: true }],
    ]);
  });

  it('opens nothing when closed without a choice', async () => {
    const view = await render(sheet(true));

    await fireEvent.press(screen.getByTestId('q-backdrop', { includeHiddenElements: true }));
    await view.rerender(sheet(false));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('drops the choice when reopened before it has closed', async () => {
    const view = await render(sheet(true));
    mockModal.open = true;

    await fireEvent.press(screen.getByTestId('q-food'));
    await view.rerender(sheet(false));
    await view.rerender(sheet(true));
    await fireEvent.press(screen.getByTestId('q-backdrop', { includeHiddenElements: true }));
    mockModal.open = false;
    await view.rerender(sheet(false));

    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens nothing when it is removed while closing', async () => {
    const view = await render(sheet(true));
    mockModal.open = true;

    await fireEvent.press(screen.getByTestId('q-food'));
    await view.unmount();

    expect(navigate).not.toHaveBeenCalled();
  });


  it('starts on the meal of the hour and on Food at every opening', async () => {
    const view = await open();

    expect(screen.getByTestId('q-slot-dinner')).toBeChecked();
    await press('q-slot-lunch');
    await press('q-mode-workout');
    expect(screen.queryByTestId('q-food')).toBeNull();
    expect(screen.queryByTestId('q-meal-m1')).toBeNull();

    // The content stays mounted while the sheet closes, so only a new opening resets it.
    mockModal.open = true;
    await view.rerender(sheet(false));
    await view.rerender(sheet(true));
    await settle();

    expect(screen.getByTestId('q-slot-dinner')).toBeChecked();
    expect(screen.queryByTestId('q-workout')).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('loads nothing while closed', async () => {
    await render(sheet(false));
    await settle();

    expect(load).not.toHaveBeenCalled();
  });

  it.each([
    ['2026-12-25T23:59:59Z', '2026-12-25'],
    ['2026-12-26T00:00:00Z', '2026-12-26'],
  ])('at %s loads and searches for %s', async (now, date) => {
    jest.setSystemTime(new Date(now));
    const view = await open();

    expect(load).toHaveBeenCalledWith(date);
    await press('q-food');
    await view.rerender(sheet(false));
    expect(navigate.mock.calls[0][0]).toBe(`/(app)/nutrition/lookup?date=${date}&slot=snacks`);
  });

  it('logs to the new day when midnight passed while open', async () => {
    jest.setSystemTime(new Date('2026-12-25T23:59:59Z'));
    await open();
    jest.setSystemTime(new Date('2026-12-26T00:00:00Z'));
    await press('q-meal-m1');

    expect(apply).toHaveBeenCalledWith(MEAL, '2026-12-26', 'snacks');
  });

  it('reads the new day before copying yesterday past midnight', async () => {
    jest.setSystemTime(new Date('2026-12-25T23:59:59Z'));
    await open();
    await press('q-slot-breakfast');
    jest.setSystemTime(new Date('2026-12-26T00:00:00Z'));
    await press('q-yesterday');
    await settle();

    expect(copy).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(load).toHaveBeenLastCalledWith('2026-12-26');
  });

  it('offers Same as yesterday only for a meal that had entries', async () => {
    await open();

    // The default, dinner, is not in yesterday's day at all; lunch is there but empty.
    expect(screen.queryByTestId('q-yesterday')).toBeNull();
    await press('q-slot-lunch');
    expect(screen.queryByTestId('q-yesterday')).toBeNull();
    await press('q-slot-breakfast');
    expect(screen.getByText("Same as yesterday's breakfast")).toBeTruthy();
  });

  it('hides the One tap section when there is nothing to offer', async () => {
    load.mockResolvedValue({ ...DATA, savedMeals: [] });
    await open();

    expect(screen.queryByText('One tap')).toBeNull();
    expect(screen.queryByTestId('q-error')).toBeNull();
  });

  it.each([
    ['q-yesterday', "Yesterday's breakfast", () => copy, [ENTRIES, '2026-12-25', 'breakfast']],
    ['q-meal-m1', 'Oats bowl', () => apply, [MEAL, '2026-12-25', 'breakfast']],
  ])('%s writes once, closes, and offers Undo', async (button, name, mock, args) => {
    await open();
    await press('q-slot-breakfast');

    await press(button);
    await press(button);
    await settle();

    expect(mock().mock.calls).toEqual([args]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledTimes(1);
    const [toast] = mockShowToast.mock.calls[0];
    expect(toast).toMatchObject({
      message: `${name} added to breakfast`,
      action: { label: 'Undo' },
    });

    await act(async () => toast.action.onPress());
    expect(undo).toHaveBeenCalledWith(['n1', 'n2']);
    expect(mockShowToast).toHaveBeenLastCalledWith({ message: 'Removed from breakfast' });
  });

  it.each([
    ['partial', ['n1'], 'Only 1 of 2 foods added to breakfast', true],
    ['failed', [], "Unable to add Yesterday's breakfast. Check your diary and try again.", false],
    ['success', [], "Yesterday's breakfast added to breakfast", false],
  ])('reports a %s write with ids %j', async (status, entryIds, message, undoable) => {
    copy.mockResolvedValue({ status, entryIds });
    await open();
    await press('q-slot-breakfast');
    await press('q-yesterday');
    await settle();

    const [toast] = mockShowToast.mock.calls[0];
    expect(toast.message).toBe(message);
    expect(Boolean(toast.action)).toBe(undoable);
  });

  it.each([
    ['partial', 'Some meal entries could not be removed. Check your diary and try again.'],
    ['failed', 'Unable to undo meal entries. Check your connection and try again.'],
    ['unauthorized', null],
  ])('reports a %s Undo', async (status, message) => {
    undo.mockResolvedValue({ status, entryIds: [] });
    await open();
    await press('q-meal-m1');
    await settle();
    await act(async () => mockShowToast.mock.calls[0][0].action.onPress());

    expect(mockShowToast.mock.calls.slice(1)).toEqual(message ? [[{ message }]] : []);
  });

  it('shows nothing for a write that was unauthorized', async () => {
    apply.mockResolvedValue({ status: 'unauthorized', entryIds: [] });
    await open();
    await press('q-meal-m1');
    await settle();

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('shows no one-tap actions and no error after a 401 load', async () => {
    load.mockResolvedValue({ unauthorized: true, yesterday: null, savedMeals: DATA.savedMeals });
    await open();

    expect(screen.queryByText('One tap')).toBeNull();
    expect(screen.queryByTestId('q-error')).toBeNull();
    expect(screen.queryByTestId('q-loading')).toBeNull();
  });

  it('keeps what loaded on a partial failure and retries', async () => {
    load.mockResolvedValueOnce({ ...DATA, yesterday: null });
    load.mockResolvedValueOnce({ ...DATA, savedMeals: null });
    await open();
    await press('q-slot-breakfast');

    expect(screen.getByTestId('q-error')).toBeTruthy();
    expect(screen.getByTestId('q-meal-m1')).toBeTruthy();
    await press('q-error-retry');
    await settle();

    expect(screen.queryByTestId('q-error')).toBeNull();
    expect(screen.getByTestId('q-meal-m1')).toBeTruthy();
    expect(screen.getByTestId('q-yesterday')).toBeTruthy();
  });

  it('ignores a load that resolves after a newer opening', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    load.mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)));
    const view = await render(sheet(true));
    expect(screen.getByTestId('q-loading')).toBeTruthy();

    await view.rerender(sheet(false));
    await view.rerender(sheet(true));
    await settle();
    await act(async () => resolveFirst({ ...DATA, savedMeals: [{ ...MEAL, id: 'old' }] }));

    expect(screen.getByTestId('q-meal-m1')).toBeTruthy();
    expect(screen.queryByTestId('q-meal-old')).toBeNull();
  });

  it('has no scan button on web', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await open();

    expect(screen.queryByTestId('q-scan')).toBeNull();
    expect(screen.getByTestId('q-food')).toBeTruthy();
  });
});
