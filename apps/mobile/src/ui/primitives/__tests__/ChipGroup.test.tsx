import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { ChipGroup, type ChipGroupProps } from '@/ui/primitives/ChipGroup';
import { deriveColors, PALETTES } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const derived = deriveColors(palette);
const onChange = jest.fn();

const OPTIONS = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
];

function Controlled({ value: initial = 'lunch', ...props }: Partial<ChipGroupProps>) {
  const [value, setValue] = useState(initial);
  return (
    <ThemeProvider>
      <ChipGroup
        testID="c"
        label="Meal"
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

const renderGroup = (props: Partial<ChipGroupProps> = {}) => render(<Controlled {...props} />);

const radio = (name: string) => screen.getByRole('radio', { name });
const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);
const checked = () =>
  screen.queryAllByRole('radio', { checked: true }).map((chip) => chip.props.accessibilityLabel);
const tabStops = () => screen.getAllByRole('radio').map((chip) => chip.props.tabIndex);
const keyDown = async (name: string, key: string, modifiers = {}) => {
  const preventDefault = jest.fn();
  await fireEvent(radio(name), 'keyDown', { key, preventDefault, ...modifiers });
  return preventDefault;
};

describe('ChipGroup', () => {
  beforeEach(() => {
    onChange.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is a named radio group with one checked chip', async () => {
    await renderGroup();

    expect(screen.getByLabelText('Meal')).toHaveProp('accessibilityRole', 'radiogroup');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(checked()).toEqual(['Lunch']);
  });

  it('moves the selection on press, and reports each change once', async () => {
    await renderGroup();

    await fireEvent.press(radio('Lunch'));
    expect(onChange).not.toHaveBeenCalled();

    await fireEvent.press(radio('Dinner'));
    expect(onChange.mock.calls).toEqual([['dinner']]);
    expect(checked()).toEqual(['Dinner']);
  });

  it.each(['brunch', '', 'Lunch'])('checks no chip for the unmatched value %j', async (value) => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await renderGroup({ value });

    expect(checked()).toEqual([]);
    expect(tabStops()).toEqual([0, -1, -1]);
  });

  it('draws the selected chip lit and shows pressed on an unselected one', async () => {
    await renderGroup();

    expect(styleOf('c-lunch-surface')).toMatchObject({
      backgroundColor: palette.cta,
      borderColor: 'transparent',
    });
    expect(screen.getByText('Lunch')).toHaveStyle({ color: palette.onCta, fontSize: 14 });
    expect(styleOf('c-dinner-surface')).toMatchObject({
      backgroundColor: 'transparent',
      borderColor: derived.lineStrong,
      borderWidth: 1,
      minHeight: 44,
    });
    expect(screen.getByText('Dinner')).toHaveStyle({ color: palette.ink });
    expect(styleOf('c-dinner')).toMatchObject({ minHeight: 44, minWidth: 44 });

    await fireEvent(radio('Dinner'), 'pressIn');
    expect(styleOf('c-dinner-surface').backgroundColor).toBe(derived.pressed);
    await fireEvent(radio('Dinner'), 'pressOut');
    expect(styleOf('c-dinner-surface').backgroundColor).toBe('transparent');

    await fireEvent(radio('Lunch'), 'pressIn');
    expect(styleOf('c-lunch-surface')).toMatchObject({
      backgroundColor: palette.cta,
      transform: [{ scale: 0.97 }],
    });
  });

  it('is 45% opaque, announced, and ignores presses and keys when disabled', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await renderGroup({ disabled: true });

    expect(styleOf('c').opacity).toBe(0.45);
    expect(screen.getByTestId('c')).toBeDisabled();
    for (const { label } of OPTIONS) {
      expect(radio(label)).toBeDisabled();
    }
    expect(tabStops()).toEqual([-1, -1, -1]);
    await fireEvent.press(radio('Dinner'));
    await keyDown('Lunch', 'ArrowRight');
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ['ArrowRight', 'lunch', 'Dinner'],
    ['ArrowDown', 'lunch', 'Dinner'],
    ['ArrowLeft', 'lunch', 'Breakfast'],
    ['ArrowUp', 'lunch', 'Breakfast'],
    ['ArrowRight', 'dinner', 'Breakfast'],
    ['ArrowLeft', 'breakfast', 'Dinner'],
  ])('on web, %s from %s selects %s', async (key, value, expected) => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await renderGroup({ value });
    const from = OPTIONS.find((option) => option.value === value)!.label;
    const focus = jest.spyOn(ReactNative.View.prototype as unknown as { focus(): void }, 'focus');
    focus.mockClear();

    const preventDefault = await keyDown(from, key);

    expect(preventDefault).toHaveBeenCalled();
    expect(focus.mock.contexts[0]).toHaveProperty('props.accessibilityLabel', expected);
    expect(checked()).toEqual([expected]);
    expect(tabStops()).toEqual(OPTIONS.map(({ label }) => (label === expected ? 0 : -1)));
  });

  it('on web, Space selects the focused chip', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await renderGroup({ value: 'brunch' });

    await keyDown('Breakfast', ' ');

    expect(checked()).toEqual(['Breakfast']);
  });

  it.each([
    ['Tab', {}],
    ['Enter', {}],
    ['ArrowLeft', { altKey: true }],
    ['ArrowRight', { ctrlKey: true }],
    ['ArrowRight', { metaKey: true }],
  ])('on web, leaves %s %j to the browser', async (key, modifiers) => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await renderGroup();

    const preventDefault = await keyDown('Lunch', key, modifiers);

    expect(preventDefault).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps every chip focusable on native', async () => {
    await renderGroup();

    expect(tabStops()).toEqual([undefined, undefined, undefined]);
  });

  it('shows the focus ring on the focused chip only', async () => {
    await renderGroup();

    await fireEvent(radio('Dinner'), 'focus', { target: {} });
    expect(styleOf('c-dinner-surface')).toMatchObject({ outlineWidth: 2, outlineOffset: 3 });
    expect(styleOf('c-lunch-surface').outlineWidth).toBeUndefined();

    await fireEvent(radio('Dinner'), 'blur');
    expect(styleOf('c-dinner-surface').outlineWidth).toBeUndefined();
  });
});
