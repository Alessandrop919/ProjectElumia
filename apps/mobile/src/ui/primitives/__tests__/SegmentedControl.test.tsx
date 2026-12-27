import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import {
  SegmentedControl,
  type SegmentedControlProps,
  type SegmentOptions,
} from '@/ui/primitives/SegmentedControl';
import { deriveColors, PALETTES } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const derived = deriveColors(palette);
const onChange = jest.fn();

const OPTIONS: SegmentOptions = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
];
const WITH_DISABLED: SegmentOptions = [
  OPTIONS[0],
  { value: 'month', label: 'Month', disabled: true },
  { value: 'year', label: 'Year' },
];

function Controlled({ value: initial = 'month', ...props }: Partial<SegmentedControlProps>) {
  const [value, setValue] = useState(initial);
  return (
    <ThemeProvider>
      <SegmentedControl
        testID="s"
        label="Range"
        options={OPTIONS}
        {...props}
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
      />
    </ThemeProvider>
  );
}

const renderControl = (props: Partial<SegmentedControlProps> = {}) =>
  render(<Controlled {...props} />);

const radio = (name: string) => screen.getByRole('radio', { name });
const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);
const checked = () =>
  screen.queryAllByRole('radio', { checked: true }).map((item) => item.props.accessibilityLabel);
const tabStops = () => screen.getAllByRole('radio').map((item) => item.props.tabIndex);
const keyDown = async (name: string, key: string, modifiers = {}) => {
  const preventDefault = jest.fn();
  await fireEvent(radio(name), 'keyDown', { key, preventDefault, ...modifiers });
  return preventDefault;
};
const onWeb = () => jest.replaceProperty(ReactNative.Platform, 'OS', 'web');

describe('SegmentedControl', () => {
  beforeEach(() => {
    onChange.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is a named radio group with one checked segment', async () => {
    await renderControl();

    expect(screen.getByLabelText('Range')).toHaveProp('accessibilityRole', 'radiogroup');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(checked()).toEqual(['Month']);
  });

  it.each([2, 4])('draws %i equal segments', async (count) => {
    const options = ['a', 'b', 'c', 'd']
      .slice(0, count)
      .map((value) => ({ value, label: value })) as unknown as SegmentOptions;
    await renderControl({ options, value: options[count - 1].value });

    expect(screen.getAllByRole('radio')).toHaveLength(count);
    for (const { value } of options) {
      expect(styleOf(`s-${value}`)).toMatchObject({ flex: 1, minWidth: 0, minHeight: 44 });
    }
    expect(styleOf('s-selection')).toMatchObject({
      width: `${100 / count}%`,
      left: `${((count - 1) * 100) / count}%`,
    });
  });

  it('accepts two to four options by type, and no other count', () => {
    const option = { value: 'a', label: 'A' };
    // @ts-expect-error one option is below the minimum
    const one: SegmentOptions = [option];
    const two: SegmentOptions = [option, option];
    const four: SegmentOptions = [option, option, option, option];
    // @ts-expect-error five options are above the maximum
    const five: SegmentOptions = [option, option, option, option, option];

    expect([one, two, four, five].map((list) => list.length)).toEqual([1, 2, 4, 5]);
  });

  it('moves the selection on press, and reports each change once', async () => {
    await renderControl();

    await fireEvent.press(radio('Month'));
    expect(onChange).not.toHaveBeenCalled();

    await fireEvent.press(radio('Year'));
    expect(onChange.mock.calls).toEqual([['year']]);
    expect(checked()).toEqual(['Year']);
  });

  it.each(['day', '', 'Month'])('selects nothing for the unmatched value %j', async (value) => {
    onWeb();
    await renderControl({ value });

    expect(checked()).toEqual([]);
    expect(screen.queryByTestId('s-selection')).toBeNull();
    expect(tabStops()).toEqual([0, -1, -1]);
  });

  it('draws the track, the selection, and pressed on an unselected segment', async () => {
    await renderControl();

    expect(styleOf('s')).toMatchObject({ backgroundColor: derived.fill, borderRadius: 999 });
    expect(styleOf('s-selection')).toMatchObject({
      backgroundColor: palette.raised,
      borderColor: derived.lineStrong,
    });
    expect(screen.getByText('Month')).toHaveStyle({
      color: palette.ink,
      fontFamily: 'Geologica-Medium',
    });
    expect(screen.getByText('Year')).toHaveStyle({
      color: palette.inkSecondary,
      fontFamily: 'Geologica-Regular',
    });

    await fireEvent(radio('Year'), 'pressIn');
    expect(styleOf('s-year-surface').backgroundColor).toBe(derived.pressed);
    expect(screen.getByText('Year')).toHaveStyle({ color: palette.ink });
    await fireEvent(radio('Year'), 'pressOut');
    expect(styleOf('s-year-surface').backgroundColor).toBe('transparent');

    await fireEvent(radio('Month'), 'pressIn');
    expect(styleOf('s-month-surface')).toMatchObject({
      backgroundColor: 'transparent',
      transform: [{ scale: 0.97 }],
    });
  });

  it('cannot select a disabled option, which is 45% opaque and announced', async () => {
    onWeb();
    await renderControl({ options: WITH_DISABLED, value: 'week' });

    expect(radio('Month')).toBeDisabled();
    expect(styleOf('s-month').opacity).toBe(0.45);
    expect(styleOf('s-week').opacity).toBeUndefined();
    await fireEvent.press(radio('Month'));
    await keyDown('Month', ' ');
    expect(onChange).not.toHaveBeenCalled();
    expect(checked()).toEqual(['Week']);
  });

  it.each([
    ['ArrowRight', 'week', 'Year'],
    ['ArrowLeft', 'week', 'Year'],
    ['ArrowRight', 'year', 'Week'],
    ['ArrowLeft', 'year', 'Week'],
  ])('on web, %s from %s passes over the disabled option', async (key, value, expected) => {
    onWeb();
    await renderControl({ options: WITH_DISABLED, value });

    await keyDown(value === 'week' ? 'Week' : 'Year', key);

    expect(checked()).toEqual([expected]);
  });

  it('on web, moves the tab stop off a disabled selected or first option', async () => {
    onWeb();
    await renderControl({ options: WITH_DISABLED, value: 'month' });
    expect(tabStops()).toEqual([0, -1, -1]);

    await renderControl({
      options: [{ value: 'week', label: 'Week', disabled: true }, OPTIONS[1]!],
      value: 'none',
    });
    expect(tabStops()).toEqual([-1, 0]);
  });

  it('is 45% opaque once, announced, and ignores presses and keys when disabled', async () => {
    onWeb();
    await renderControl({ disabled: true, options: WITH_DISABLED });

    expect(styleOf('s').opacity).toBe(0.45);
    expect(styleOf('s-month').opacity).toBeUndefined();
    expect(screen.getByTestId('s')).toBeDisabled();
    for (const { label } of WITH_DISABLED) {
      expect(radio(label)).toBeDisabled();
    }
    expect(tabStops()).toEqual([-1, -1, -1]);
    await fireEvent.press(radio('Year'));
    await keyDown('Week', 'ArrowRight');
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ['ArrowRight', 'Year'],
    ['ArrowDown', 'Year'],
    ['ArrowLeft', 'Week'],
    ['ArrowUp', 'Week'],
  ])('on web, %s selects and focuses the next segment', async (key, expected) => {
    onWeb();
    await renderControl();
    const focus = jest.spyOn(ReactNative.View.prototype as unknown as { focus(): void }, 'focus');
    focus.mockClear();

    const preventDefault = await keyDown('Month', key);

    expect(preventDefault).toHaveBeenCalled();
    expect(focus.mock.contexts[0]).toHaveProperty('props.accessibilityLabel', expected);
    expect(checked()).toEqual([expected]);
    expect(tabStops()).toEqual(OPTIONS.map(({ label }) => (label === expected ? 0 : -1)));
  });

  it('on web, Space selects the focused segment', async () => {
    onWeb();
    await renderControl();

    await keyDown('Year', ' ');

    expect(checked()).toEqual(['Year']);
  });

  it.each([
    ['Tab', {}],
    ['Enter', {}],
    ['ArrowLeft', { altKey: true }],
    ['ArrowRight', { ctrlKey: true }],
    ['ArrowRight', { metaKey: true }],
  ])('on web, leaves %s %j to the browser', async (key, modifiers) => {
    onWeb();
    await renderControl();

    const preventDefault = await keyDown('Month', key, modifiers);

    expect(preventDefault).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps every segment focusable on native', async () => {
    await renderControl();

    expect(tabStops()).toEqual([undefined, undefined, undefined]);
  });

  it('shows the focus ring on the focused segment only', async () => {
    await renderControl();

    await fireEvent(radio('Year'), 'focus', { target: {} });
    expect(styleOf('s-year-surface')).toMatchObject({ outlineWidth: 2, outlineOffset: 3 });
    expect(styleOf('s-month-surface').outlineWidth).toBeUndefined();

    await fireEvent(radio('Year'), 'blur');
    expect(styleOf('s-year-surface').outlineWidth).toBeUndefined();
  });
});
