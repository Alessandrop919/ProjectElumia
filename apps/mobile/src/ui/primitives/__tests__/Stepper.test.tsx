import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { Stepper, type StepperProps } from '@/ui/primitives/Stepper';
import { deriveColors, PALETTES } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const derived = deriveColors(palette);
const onChange = jest.fn();

type Props = Partial<StepperProps> & { initial?: number };

function Harness({ initial = 50, ...props }: Props) {
  const [value, setValue] = useState(initial);
  return (
    <Stepper
      testID="s"
      label="Weight"
      value={value}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
      {...props}
    />
  );
}

const view = (props: Props = {}) => (
  <ThemeProvider>
    <Harness {...props} />
  </ThemeProvider>
);

const input = () => screen.getByTestId('s');
const minus = () => screen.getByTestId('s-decrease');
const plus = () => screen.getByTestId('s-increase');
const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);
const values = () => onChange.mock.calls.map(([value]) => value);

/** The events React Native's own press handling reads, so its timers are the real ones. */
const touch = (pageX = 0, pageY = 0) => ({
  persist: () => {},
  currentTarget: {
    measure: (callback: (...box: number[]) => void) => callback(0, 0, 44, 44, 0, 0),
  },
  nativeEvent: { pageX, pageY, touches: [{ pageX, pageY }], changedTouches: [], timestamp: 0 },
});
const down = (button: ReturnType<typeof plus>) => fireEvent(button, 'responderGrant', touch());
const up = (button: ReturnType<typeof plus>) => fireEvent(button, 'responderRelease', touch());
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
/** One timer at a time, so that each step is rendered before the next. */
async function waitTicks(count: number) {
  for (let tick = 0; tick < count; tick += 1) {
    await wait(90);
  }
}

describe('Stepper', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    onChange.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('draws a 52 high pill with 44x44 named buttons and the unit', async () => {
    await render(view({ unit: 'kg' }));

    expect(styleOf('s-frame')).toMatchObject({
      minHeight: 52,
      borderWidth: 1,
      borderColor: derived.lineStrong,
    });
    expect(screen.getByRole('button', { name: 'Decrease Weight' })).toBe(minus());
    expect(screen.getByRole('button', { name: 'Increase Weight' })).toBe(plus());
    expect(minus()).toHaveStyle({ width: 44, height: 44 });
    expect(screen.getByText('kg')).toBeOnTheScreen();
    expect(screen.getByLabelText('Weight')).toBe(input());
    expect(input().props.value).toBe('50');
  });

  it('turns the edge ink and draws the focus ring while typing', async () => {
    await render(view());

    await fireEvent(input(), 'focus');
    expect(styleOf('s-frame')).toMatchObject({
      borderColor: palette.ink,
      outlineColor: palette.ink,
      outlineWidth: 2,
      outlineOffset: 3,
    });

    await fireEvent(input(), 'blur');
    expect(styleOf('s-frame').borderColor).toBe(derived.lineStrong);
  });

  it('moves exactly one step for one tap', async () => {
    await render(view({ step: 2.5 }));

    await down(plus());
    expect(plus()).toHaveStyle({ backgroundColor: derived.pressed });
    await wait(100);
    await up(plus());
    await wait(1000);

    expect(values()).toEqual([52.5]);
    expect(input().props.value).toBe('52.5');
  });

  it('steps once for a screen reader or keyboard activation', async () => {
    await render(view());

    await fireEvent.press(minus());

    expect(values()).toEqual([49]);
  });

  it('repeats from 420ms every 90ms, with no extra step on release', async () => {
    await render(view());

    await down(plus());
    await wait(419);
    expect(values()).toEqual([]);
    await wait(1);
    expect(values()).toEqual([51]);
    await wait(89);
    expect(values()).toEqual([51]);
    await wait(1);
    expect(values()).toEqual([51, 52]);
    await up(plus());
    await wait(1000);

    expect(values()).toEqual([51, 52]);
  });

  it('counts a release just before 420ms as one tap', async () => {
    await render(view());

    await down(plus());
    await wait(419);
    await up(plus());
    await wait(1000);

    expect(values()).toEqual([51]);
  });

  it.each([
    // A cancelled touch has no release.
    ['the touch is cancelled', () => fireEvent(plus(), 'responderTerminate', touch()), false],
    ['the finger leaves', () => fireEvent(plus(), 'responderMove', touch(200, 200)), true],
    ['the mouse leaves', () => fireEvent(plus(), 'pointerLeave'), true],
  ])('stops repeating when %s, with no further step', async (_, end, released) => {
    await render(view());

    await down(plus());
    await wait(420);
    await end();
    await waitTicks(5);
    if (released) {
      await up(plus());
    }

    expect(values()).toEqual([51]);
  });

  it('does not repeat when the mouse left before 420ms', async () => {
    await render(view());

    await down(plus());
    await fireEvent(plus(), 'pointerLeave');
    await wait(1000);

    expect(values()).toEqual([]);
  });

  it.each([
    ['max', () => plus(), { initial: 97, max: 99 }, [98, 99]],
    ['min', () => minus(), { initial: 12, min: 10 }, [11, 10]],
  ])('stops repeating at %s', async (_, button, props, expected) => {
    await render(view(props));

    await down(button());
    await wait(420);
    await waitTicks(5);

    expect(values()).toEqual(expected);
    expect(button()).toBeDisabled();
  });

  it('stops repeating when it becomes disabled', async () => {
    await render(view());

    await down(plus());
    await wait(420);
    await screen.rerender(view({ disabled: true }));
    await screen.rerender(view({ disabled: false }));
    await waitTicks(5);

    expect(values()).toEqual([51]);
  });

  it('stops repeating when it is removed', async () => {
    await render(view());

    await down(plus());
    await wait(420);
    await screen.unmount();
    await waitTicks(5);

    expect(values()).toEqual([51]);
  });

  it.each([
    [10, true, false],
    [11, false, false],
    [19, false, false],
    [20, false, true],
  ])('disables the buttons only at the limits: %d', async (initial, noLess, noMore) => {
    await render(view({ initial, min: 10, max: 20 }));

    expect(minus().props.accessibilityState.disabled).toBe(noLess);
    expect(plus().props.accessibilityState.disabled).toBe(noMore);
    expect(styleOf('s-decrease').opacity).toBe(noLess ? 0.45 : undefined);
    expect(styleOf('s-increase').opacity).toBe(noMore ? 0.45 : undefined);
  });

  it('keeps a step that crosses a limit inside the range', async () => {
    await render(view({ initial: 99, max: 100, step: 2.5 }));

    await fireEvent.press(plus());

    expect(values()).toEqual([100]);
  });

  it('is faded once and announced as disabled', async () => {
    await render(view({ disabled: true, initial: 0 }));

    expect(styleOf('s-frame').opacity).toBe(0.45);
    expect(styleOf('s-decrease').opacity).toBeUndefined();
    expect(minus()).toBeDisabled();
    expect(plus()).toBeDisabled();
    expect(input()).toBeDisabled();
    expect(input().props.editable).toBe(false);
    await fireEvent(input(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(values()).toEqual([]);
  });

  it.each([
    ['72,5', 72.5],
    ['72.5', 72.5],
    ['10', 10],
    ['9.9', 10],
    ['100', 100],
    ['100.1', 100],
  ])('takes the typed %s on blur, limited to the range', async (text, expected) => {
    await render(view({ min: 10, max: 100 }));

    await fireEvent(input(), 'focus');
    await fireEvent.changeText(input(), text);
    expect(input().props.value).toBe(text);
    expect(values()).toEqual([]);
    await fireEvent(input(), 'blur');

    expect(values()).toEqual([expected]);
    expect(input().props.value).toBe(String(expected));
  });

  it('takes the typed value on submit', async () => {
    await render(view());

    await fireEvent(input(), 'focus');
    await fireEvent.changeText(input(), '60');
    await fireEvent(input(), 'submitEditing');

    expect(values()).toEqual([60]);
  });

  it.each(['', '  ', 'abc', '5kg', '1.2.3', '1e3'])(
    'restores the last value for %j',
    async (text) => {
      await render(view());

      await fireEvent(input(), 'focus');
      await fireEvent.changeText(input(), text);
      await fireEvent(input(), 'blur');

      expect(values()).toEqual([]);
      expect(input().props.value).toBe('50');
    },
  );

  const controlled = (value: number, props: Partial<StepperProps> = {}) => (
    <ThemeProvider>
      <Stepper testID="s" label="Weight" value={value} onChange={onChange} {...props} />
    </ThemeProvider>
  );

  it('keeps a value that changed outside while focused and untouched', async () => {
    await render(controlled(50));

    await fireEvent(input(), 'focus');
    await screen.rerender(controlled(80));
    expect(input().props.value).toBe('80');
    await fireEvent(input(), 'blur');

    expect(values()).toEqual([]);
    expect(input().props.value).toBe('80');
  });

  it.each([5, 101, 50.12345678])('emits nothing for an untouched %d', async (value) => {
    await render(controlled(value, { min: 10, max: 100 }));

    await fireEvent(input(), 'focus');
    await fireEvent(input(), 'submitEditing');
    await fireEvent(input(), 'blur');

    expect(values()).toEqual([]);
    expect(input().props.value).toBe(String(value));
  });

  it('drops the typed text when it was disabled before the blur', async () => {
    await render(controlled(50));

    await fireEvent(input(), 'focus');
    await fireEvent.changeText(input(), '60');
    await screen.rerender(controlled(50, { disabled: true }));
    // fireEvent skips a read-only input, but its blur can still arrive.
    await act(() => input().props.onBlur());

    expect(values()).toEqual([]);
    expect(input().props.value).toBe('50');
  });

  it('does not replace the text being typed when the value changes outside', async () => {
    await render(controlled(50));

    await fireEvent(input(), 'focus');
    await fireEvent.changeText(input(), '7');
    await screen.rerender(controlled(80));

    expect(input().props.value).toBe('7');
  });

  it('steps from the typed number while it is being edited', async () => {
    await render(view({ step: 2.5 }));

    await fireEvent(input(), 'focus');
    await fireEvent.changeText(input(), '60');
    await fireEvent.press(plus());
    await fireEvent(input(), 'blur');

    expect(values()).toEqual([62.5]);
    expect(input().props.value).toBe('62.5');
  });

  it('does not drift with decimal steps', async () => {
    await render(view({ initial: 0, step: 0.1 }));

    for (let tap = 0; tap < 3; tap += 1) {
      await fireEvent.press(plus());
    }

    expect(values()).toEqual([0.1, 0.2, 0.3]);
  });

  it('sets the adjustable role and actions on native', async () => {
    await render(view({ unit: 'kg' }));

    expect(input().props.accessibilityRole).toBe('adjustable');
    expect(input().props.accessibilityValue).toEqual({ text: '50 kg' });
    expect(input().props.accessibilityActions).toEqual([
      { name: 'increment' },
      { name: 'decrement' },
    ]);
    for (const actionName of ['increment', 'decrement', 'decrement']) {
      await fireEvent(input(), 'accessibilityAction', { nativeEvent: { actionName } });
    }

    expect(values()).toEqual([51, 50, 49]);
  });

  it('is a spin button with arrow keys on web', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await render(view({ min: 10, max: 100 }));

    expect(input().props).toMatchObject({
      role: 'spinbutton',
      'aria-valuemin': 10,
      'aria-valuemax': 100,
      'aria-valuenow': 50,
    });
    const preventDefault = jest.fn();
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowDown', 'a']) {
      await fireEvent(input(), 'keyPress', { nativeEvent: { key }, preventDefault });
    }

    expect(values()).toEqual([51, 50, 49]);
    expect(preventDefault).toHaveBeenCalledTimes(3);
  });
});
