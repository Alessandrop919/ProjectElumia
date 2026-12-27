import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import * as motion from '@/ui/motion';
import { BottomSheet, type BottomSheetProps } from '@/ui/primitives/BottomSheet';
import { deriveColors, PALETTES } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const derived = deriveColors(palette);
const onClose = jest.fn();
const originalWindow = ReactNative.Dimensions.get('window');

const sheet = (props: Partial<BottomSheetProps> = {}) => (
  <ThemeProvider>
    <BottomSheet testID="s" visible label="Quick log" onClose={onClose} {...props}>
      <ReactNative.Text>Oats</ReactNative.Text>
    </BottomSheet>
  </ThemeProvider>
);

const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);

async function drag(translationY: number, velocityY: number, end: State = State.END) {
  await act(async () => {
    fireGestureHandler(getByGestureTestId('s-drag'), [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationY: 0, velocityY: 0 },
      { state: State.ACTIVE, translationY, velocityY },
      { state: end, translationY, velocityY },
    ]);
  });
}

describe('BottomSheet', () => {
  beforeEach(() => {
    onClose.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => ReactNative.Dimensions.set({ window: originalWindow }));
  });

  it('shows the content on the sheet surface, over the backdrop, with a handle', async () => {
    await render(sheet());

    expect(screen.getByText('Oats')).toBeOnTheScreen();
    expect(screen.getByTestId('s-handle')).toBeOnTheScreen();
    expect(styleOf('s-surface').backgroundColor).toBe(palette.sheet);
    expect(styleOf('s-root').backgroundColor).toBe(derived.overlay);
  });

  it('renders nothing while closed', async () => {
    await render(sheet({ visible: false }));

    expect(screen.queryByText('Oats')).toBeNull();
  });

  it.each([
    ['at the distance limit', 120, 0, 0],
    ['past the distance limit', 121, 0, 1],
    ['at the speed limit', 1, 800, 0],
    ['past the speed limit', 1, 801, 1],
    ['fast without moving down', 0, 801, 0],
    ['fast after moving up', -1, 801, 0],
  ])('on a drag %s (%i, %i) closes %i times', async (_name, distance, velocity, calls) => {
    await render(sheet());

    await drag(distance, velocity);

    expect(onClose).toHaveBeenCalledTimes(calls);
  });

  it('stays open when the drag is cancelled', async () => {
    await render(sheet());

    await drag(400, 2000, State.CANCELLED);

    expect(onClose).not.toHaveBeenCalled();
  });

  // Android Back, and Escape on web, both arrive as the modal's close request.
  it.each([
    ['the backdrop', () => fireEvent.press(screen.getByRole('button', { name: 'Close' }))],
    ['a close request', () => fireEvent(screen.getByTestId('s'), 'requestClose')],
    ['the screen reader escape', () => fireEvent(screen.getByTestId('s-root'), 'accessibilityEscape')],
    ['a drag', () => drag(121, 0)],
  ])('closes once by %s, even when repeated or combined', async (_name, dismiss) => {
    await render(sheet());

    await dismiss();
    await dismiss();
    await fireEvent(screen.getByTestId('s'), 'requestClose');
    await drag(121, 0);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the backdrop', () => fireEvent.press(screen.getByRole('button', { name: 'Close' }))],
    ['a close request', () => fireEvent(screen.getByTestId('s'), 'requestClose')],
    ['the screen reader escape', () => fireEvent(screen.getByTestId('s-root'), 'accessibilityEscape')],
    ['a drag', () => drag(121, 0)],
  ])('ignores %s while it cannot be dismissed, and closes by it later', async (_name, dismiss) => {
    const { rerender } = await render(sheet({ dismissible: false }));

    await dismiss();
    expect(onClose).not.toHaveBeenCalled();

    await rerender(sheet());
    await dismiss();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('returns to rest after a blocked drag', async () => {
    const moveTo = jest.spyOn(motion, 'moveTo');
    await render(sheet({ dismissible: false }));
    moveTo.mockClear();

    await drag(400, 2000);

    expect(moveTo).toHaveBeenCalledWith(0, 'selection');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('can be closed again after it reopens', async () => {
    const { rerender } = await render(sheet());
    await fireEvent(screen.getByTestId('s'), 'requestClose');

    await rerender(sheet({ visible: false }));
    await rerender(sheet());
    await fireEvent(screen.getByTestId('s'), 'requestClose');

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it.each([
    [959, 'flex-end', undefined],
    [960, 'center', 560],
  ])('at width %i is placed %s with max width %s', async (width, justify, maxWidth) => {
    ReactNative.Dimensions.set({ window: { ...originalWindow, width } });
    await render(sheet());

    expect(styleOf('s-position').justifyContent).toBe(justify);
    expect(styleOf('s-surface').maxWidth).toBe(maxWidth);
  });

  it.each([
    [false, 'fade'],
    [true, 'none'],
  ])('with reduce motion %s animates with %s', async (reduceMotion, animationType) => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(reduceMotion);
    await render(sheet());

    expect(screen.getByTestId('s')).toHaveProp('animationType', animationType);
  });

  // The field spans 500 to 550, and 16 is kept under it, in a scroll area 300 high.
  it('scrolls the focused field back into a shrunken scroll area', async () => {
    const scrollTo = jest.spyOn(ReactNative.ScrollView.prototype as any, 'scrollTo');
    jest.spyOn(ReactNative.TextInput.State, 'currentlyFocusedInput').mockReturnValue({
      measureLayout: (_to: unknown, done: (...box: number[]) => void) => done(0, 500, 100, 50),
    } as never);
    await render(sheet());

    await fireEvent(screen.getByTestId('s-scroll'), 'layout', {
      nativeEvent: { layout: { height: 300 } },
    });

    expect(scrollTo).toHaveBeenCalledWith({ y: 266 });
  });

  describe('on web', () => {
    const os = ReactNative.Platform.OS;
    const target = globalThis as unknown as { window: Record<string, unknown> };
    const original = {
      viewport: target.window.visualViewport,
      height: target.window.innerHeight,
    };

    afterEach(() => {
      ReactNative.Platform.OS = os;
      target.window.visualViewport = original.viewport;
      target.window.innerHeight = original.height;
    });

    it.each([
      ['open', 500, 1, 300],
      ['closed', 800, 1, undefined],
      ['hidden by pinch zoom', 500, 1.01, undefined],
    ])('lifts the sheet above a keyboard that is %s', async (_name, height, scale, padding) => {
      ReactNative.Platform.OS = 'web';
      target.window.innerHeight = 800;
      target.window.visualViewport = {
        height,
        scale,
        offsetTop: 0,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      };

      await render(sheet());

      expect(styleOf('s-position').paddingBottom).toBe(padding);
    });

    // react-native-web has `currentlyFocusedField` only.
    it('scrolls the focused field back into a shrunken scroll area', async () => {
      ReactNative.Platform.OS = 'web';
      const state = ReactNative.TextInput.State as unknown as Record<string, unknown>;
      const { currentlyFocusedInput } = state;
      state.currentlyFocusedInput = undefined;
      state.currentlyFocusedField = () => ({
        measureLayout: (_to: unknown, done: (...box: number[]) => void) => done(0, 500, 100, 50),
      });
      const scrollTo = jest.spyOn(ReactNative.ScrollView.prototype as any, 'scrollTo');
      try {
        await render(sheet());
        await fireEvent(screen.getByTestId('s-scroll'), 'layout', {
          nativeEvent: { layout: { height: 300 } },
        });

        expect(scrollTo).toHaveBeenCalledWith({ y: 266 });
      } finally {
        state.currentlyFocusedInput = currentlyFocusedInput;
        delete state.currentlyFocusedField;
      }
    });
  });
});
