import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useSegments } from 'expo-router';
import * as ReactNative from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { type ToastOptions, ToastProvider, useToast } from '@/ui/primitives/Toast';
import { setPillSpace } from '@/ui/shell/pill-space';
import { PALETTES } from '@/ui/tokens';

jest.mock('expo-router', () => ({ useSegments: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: jest.fn() }));

const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const originalWindow = ReactNative.Dimensions.get('window');
const setWindowWidth = (width: number) =>
  ReactNative.Dimensions.set({ window: { ...originalWindow, width } });
const setInsets = (insets: Partial<typeof noInsets>) =>
  (useSafeAreaInsets as jest.Mock).mockReturnValue({ ...noInsets, ...insets });
const setSegments = (segments: string[] | undefined) =>
  (useSegments as jest.Mock).mockReturnValue(segments);
const hostStyle = () => ReactNative.StyleSheet.flatten(screen.getByTestId('toast-host').props.style);

function Trigger({ name, ...options }: ToastOptions & { name: string }) {
  const showToast = useToast();
  return (
    <ReactNative.Pressable testID={name} onPress={() => showToast(options)}>
      <ReactNative.Text>{name}</ReactNative.Text>
    </ReactNative.Pressable>
  );
}

const undo = jest.fn();

async function renderToasts() {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <Trigger name="first" message="Set saved" />
        <Trigger name="second" message="Food added" action={{ label: 'Undo', onPress: undo }} />
      </ToastProvider>
    </ThemeProvider>,
  );
}

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

describe('Toast', () => {
  let announce: jest.SpyInstance;
  const originalOS = ReactNative.Platform.OS;

  beforeEach(() => {
    jest.useFakeTimers();
    undo.mockClear();
    setWindowWidth(390);
    setInsets({});
    setSegments([]);
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    announce = jest
      .spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => {});
    // The preset already mocks it, so the spy keeps earlier calls.
    announce.mockClear();
  });

  afterEach(() => {
    ReactNative.Platform.OS = originalOS;
    jest.useRealTimers();
    jest.restoreAllMocks();
    setPillSpace(0);
  });

  afterAll(() => {
    ReactNative.Dimensions.set({ window: originalWindow });
  });

  it('shows a raised pill that leaves after exactly 4s', async () => {
    await renderToasts();
    expect(screen.queryByTestId('toast')).toBeNull();

    await press('first');

    expect(screen.getByText('Set saved')).toBeOnTheScreen();
    expect(screen.queryByTestId('toast-action')).toBeNull();
    expect(
      ReactNative.StyleSheet.flatten(screen.getByTestId('toast').props.style).backgroundColor,
    ).toBe(PALETTES.aphelion.raised);
    await wait(3999);
    expect(screen.getByTestId('toast')).toBeOnTheScreen();
    await wait(1);
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it('replaces the old toast and gives the new one its own 4s', async () => {
    await renderToasts();

    await press('first');
    await wait(3000);
    await press('second');

    expect(screen.queryByText('Set saved')).toBeNull();
    await wait(3999);
    expect(screen.getByText('Food added')).toBeOnTheScreen();
    await wait(1);
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it('runs the action once and closes', async () => {
    await renderToasts();
    await press('second');
    const action = screen.getByRole('button', { name: 'Undo' });

    await fireEvent.press(action);
    await fireEvent.press(action);

    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it('stays while it has focus, then takes 4s again', async () => {
    await renderToasts();
    await press('second');

    await wait(3999);
    await fireEvent(screen.getByTestId('toast'), 'focus');
    await wait(60000);
    expect(screen.getByTestId('toast')).toBeOnTheScreen();

    await fireEvent(screen.getByTestId('toast'), 'blur');
    await wait(3999);
    expect(screen.getByTestId('toast')).toBeOnTheScreen();
    await wait(1);
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it('does not let the focus of a replaced toast hold the new one', async () => {
    await renderToasts();
    await press('second');
    await fireEvent(screen.getByTestId('toast'), 'focus');

    await press('first');
    await wait(4000);

    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it.each([
    ['ios', 1],
    ['android', 0],
    ['web', 0],
  ] as const)('announces politely on %s', async (os, calls) => {
    ReactNative.Platform.OS = os;
    await renderToasts();
    expect(screen.getByTestId('toast-region')).toHaveProp('aria-live', 'polite');

    await press('first');

    expect(announce).toHaveBeenCalledTimes(calls);
    if (calls) {
      expect(announce).toHaveBeenCalledWith('Set saved', { queue: true });
    }
  });

  it('clears the timer when the provider unmounts', async () => {
    const clear = jest.spyOn(globalThis, 'clearTimeout');
    const view = await renderToasts();
    await press('first');
    clear.mockClear();

    await view.unmount();

    expect(clear).toHaveBeenCalled();
  });

  it('drops a toast fired without a provider', async () => {
    await render(<Trigger name="alone" message="Set saved" />);

    await press('alone');

    expect(screen.queryByText('Set saved')).toBeNull();
  });

  it.each([
    [390, ['(app)', 'home'], 0, 88],
    [390, ['(app)', 'nutrition'], 12, 88],
    [390, ['(app)', 'nutrition'], 13, 89],
    [959, ['(app)', 'home'], 34, 110],
  ])(
    'sits above the bottom dock at width %i on %j with bottom inset %i (paddingBottom %i)',
    async (width, segments, bottom, paddingBottom) => {
      setWindowWidth(width);
      setSegments(segments);
      setInsets({ bottom, left: 10, right: 12 });
      await renderToasts();

      expect(hostStyle()).toMatchObject({
        paddingBottom,
        paddingLeft: 10,
        paddingRight: 12,
      });
    },
  );

  it.each<[number, string[] | undefined]>([
    [390, ['(app)', 'nutrition', 'lookup']],
    [390, ['(app)', 'workouts', 'new']],
    [390, ['(auth)', 'login']],
    [390, []],
    [390, undefined],
    [960, ['(app)', 'nutrition', 'lookup']],
    [960, ['(auth)', 'login']],
    [960, []],
  ])(
    'sits above the bottom safe area when dock is hidden or outside (app) at width %i on %j',
    async (width, segments) => {
      setWindowWidth(width);
      setSegments(segments);
      setInsets({ bottom: 34, left: 25, right: 16 });
      await renderToasts();

      expect(hostStyle()).toMatchObject({
        paddingBottom: 34,
        paddingLeft: 25,
        paddingRight: 16,
      });
    },
  );

  it.each<[number, string[], number, number, number]>([
    // width, segments, pill height, bottom inset, paddingBottom
    [390, ['(app)', 'home'], 68, 0, 156],
    [959, ['(app)', 'home'], 68, 34, 178],
    [960, ['(app)', 'home'], 68, 34, 68],
    [960, ['(app)', 'home'], 33, 34, 34],
    [960, ['(app)', 'home'], 34, 34, 34],
    [960, ['(app)', 'home'], 35, 34, 35],
    [390, ['(app)', 'workouts', 'live'], 68, 34, 34],
    [390, ['(auth)', 'login'], 68, 34, 34],
  ])(
    'clears the workout pill at width %i on %j with height %i and inset %i (paddingBottom %i)',
    async (width, segments, pill, bottom, paddingBottom) => {
      setWindowWidth(width);
      setSegments(segments);
      setInsets({ bottom });
      await renderToasts();

      await act(() => setPillSpace(pill));

      expect(hostStyle()).toMatchObject({ paddingBottom });
    },
  );

  it.each([
    [960, 23, 108],
    [960, 24, 108],
    [961, 25, 109],
  ])(
    'offsets left by the left dock and keeps bottom safe area at width %i with left inset %i',
    async (width, left, paddingLeft) => {
      setWindowWidth(width);
      setSegments(['(app)', 'nutrition']);
      setInsets({ bottom: 20, left, right: 16 });
      await renderToasts();

      expect(hostStyle()).toMatchObject({
        paddingBottom: 20,
        paddingLeft,
        paddingRight: 16,
      });
    },
  );
});
