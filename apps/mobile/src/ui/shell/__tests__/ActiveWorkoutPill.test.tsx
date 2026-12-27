import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { ActiveWorkoutPill, type ActiveWorkoutPillProps } from '@/ui/shell/ActiveWorkoutPill';

const onPress = jest.fn();
const originalWindow = ReactNative.Dimensions.get('window');
const HIDDEN = { includeHiddenElements: true };
const CIRCUMFERENCE = 2 * Math.PI * 15;

async function renderPill(props: Partial<ActiveWorkoutPillProps> = {}) {
  await render(
    <ThemeProvider>
      <ActiveWorkoutPill
        testID="pill"
        name="Push day"
        setsDone={3}
        setsTotal={12}
        restRemaining={0}
        restTotal={90}
        elapsed={754}
        onPress={onPress}
        {...props}
      />
    </ThemeProvider>,
  );
}

const label = () => screen.getByTestId('pill').props.accessibilityLabel;

/** The filled share of the ring, or 0 when no arc is drawn. */
function arc() {
  const circle = screen.queryByTestId('active-workout-pill-arc', HIDDEN);
  return circle ? 1 - circle.props.strokeDashoffset / CIRCUMFERENCE : 0;
}

describe('ActiveWorkoutPill', () => {
  beforeEach(() => {
    onPress.mockClear();
    ReactNative.Dimensions.set({ window: { ...originalWindow, width: 360, fontScale: 1 } });
  });

  afterAll(() => {
    ReactNative.Dimensions.set({ window: originalWindow });
  });

  it('is one button that says the name, the sets, and the time, and returns on press', async () => {
    await renderPill();

    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: 'Push day, 3 of 12 sets done, 12:34 elapsed' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('3 of 12 sets')).toBeOnTheScreen();
    expect(screen.getByText('12:34')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('pill'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each([
    [-1, '12:34 elapsed'],
    [0, '12:34 elapsed'],
    [0.4, '00:01 rest'],
    [1, '00:01 rest'],
    [59, '00:59 rest'],
    [60, '01:00 rest'],
    [61, '01:01 rest'],
    [3599, '59:59 rest'],
    [3600, '1:00:00 rest'],
  ])('shows rest only while it runs: %s seconds left', async (restRemaining, time) => {
    await renderPill({ restRemaining, restTotal: 3600 });

    expect(label()).toBe(`Push day, 3 of 12 sets done, ${time}`);
  });

  it.each([
    [0, '00:00'],
    [1, '00:01'],
    [59, '00:59'],
    [60, '01:00'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3601, '1:00:01'],
  ])('formats %s elapsed seconds', async (elapsed, time) => {
    await renderPill({ elapsed });

    expect(screen.getByText(time)).toBeOnTheScreen();
    expect(screen.getByText('elapsed')).toBeOnTheScreen();
  });

  it.each([
    [90, 90, 1],
    [91, 90, 1],
    [45, 90, 0.5],
    [45, 0, 0],
  ])('fills the ring with the rest left: %s of %s', async (restRemaining, restTotal, filled) => {
    await renderPill({ restRemaining, restTotal });

    expect(arc()).toBeCloseTo(filled);
    expect(screen.queryByTestId('active-workout-pill-count', HIDDEN)).toBeNull();
  });

  it.each([
    [0, 12, 0],
    [3, 12, 0.25],
    [12, 12, 1],
    [13, 12, 1],
    [0, 0, 0],
  ])('fills the ring with the sets done: %s of %s', async (setsDone, setsTotal, filled) => {
    await renderPill({ setsDone, setsTotal });

    expect(arc()).toBeCloseTo(filled);
    expect(screen.getByTestId('active-workout-pill-count', HIDDEN)).toHaveTextContent(
      String(setsDone),
    );
    expect(screen.getByText(`${setsDone} of ${setsTotal} sets`)).toBeOnTheScreen();
  });

  it('says "set" for a single one', async () => {
    await renderPill({ setsDone: 0, setsTotal: 1 });

    expect(screen.getByText('0 of 1 set')).toBeOnTheScreen();
  });

  it('cuts a long name, never the time', async () => {
    const name = 'Upper body hypertrophy with extra arm and shoulder accessories';
    await renderPill({ name, elapsed: 36000 });

    expect(screen.getByText(name)).toHaveProp('numberOfLines', 1);
    expect(screen.getByText('10:00:00').props.numberOfLines).toBeUndefined();
    expect(screen.getByTestId('active-workout-pill-clock')).toHaveStyle({ flexShrink: 0 });
    expect(label()).toContain(name);
  });

  it.each([
    [1.3, true],
    [1.31, false],
    [2, false],
  ])('at font scale %s keeps the number in the ring: %s', async (fontScale, kept) => {
    ReactNative.Dimensions.set({ window: { ...originalWindow, width: 360, fontScale } });
    await renderPill();

    expect(screen.queryByTestId('active-workout-pill-count', HIDDEN) !== null).toBe(kept);
  });
});
