import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { quickLogMoment, QuickLogSheet } from '@/ui/shell/QuickLogSheet';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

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

const sheet = (visible: boolean, timeZone: string | null = 'UTC') => (
  <ThemeProvider>
    <QuickLogSheet testID="q" visible={visible} onClose={onClose} timeZone={timeZone} />
  </ThemeProvider>
);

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
    mockModal.open = false;
    jest.useFakeTimers({ now: new Date('2026-12-25T20:30:00Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ['q-food', '/(app)/nutrition/lookup?date=2026-12-26&slot=breakfast'],
    ['q-workout', '/(app)/workouts/new'],
  ])('after %s, opens %s only once the modal is gone', async (button, href) => {
    const view = await render(sheet(true, 'Asia/Tokyo'));
    mockModal.open = true;

    await fireEvent.press(screen.getByTestId(button));
    expect(onClose).toHaveBeenCalledTimes(1);
    await view.rerender(sheet(false, 'Asia/Tokyo'));
    expect(navigate).not.toHaveBeenCalled();

    mockModal.open = false;
    await view.rerender(sheet(false, 'Asia/Tokyo'));
    expect(navigate.mock.calls).toEqual([[href, { withAnchor: true }]]);
  });

  it('keeps the first choice when both buttons are pressed', async () => {
    const view = await render(sheet(true));

    await fireEvent.press(screen.getByTestId('q-workout'));
    await fireEvent.press(screen.getByTestId('q-food'));
    await view.rerender(sheet(false));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls).toEqual([['/(app)/workouts/new', { withAnchor: true }]]);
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
});
