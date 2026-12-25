import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { Button, type ButtonProps } from '@/ui/primitives/Button';
import { deriveColors, PALETTES, SPECTRUM } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const derived = deriveColors(palette);
const spectrum = SPECTRUM.light;
const onPress = jest.fn();

async function renderButton(props: Partial<ButtonProps> = {}) {
  await render(
    <ThemeProvider>
      <Button testID="b" label="Start workout" onPress={onPress} {...props} />
    </ThemeProvider>,
  );
}

const button = () => screen.getByRole('button');
const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);
const surface = () => styleOf('b-surface');
const labelColor = () =>
  ReactNative.StyleSheet.flatten(screen.getByText('Start workout').props.style).color;

describe('Button', () => {
  beforeEach(() => {
    onPress.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is a pressable button named by its label', async () => {
    await renderButton();

    expect(screen.getByRole('button', { name: 'Start workout' })).toBeEnabled();
    expect(button()).not.toBeBusy();
    await fireEvent.press(button());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('takes another accessible name', async () => {
    await renderButton({ accessibilityLabel: 'Start push day' });

    expect(screen.getByRole('button', { name: 'Start push day' })).toBeOnTheScreen();
  });

  it.each([
    ['primary', palette.cta, palette.onCta, palette.cta, 0.97],
    ['secondary', derived.fill, palette.ink, derived.pressed, 1],
    ['ghost', 'transparent', palette.ink, derived.pressed, 1],
    ['danger', spectrum.danger, spectrum.onDanger, spectrum.danger, 0.97],
  ] as const)('draws %s at rest and pressed', async (variant, fill, ink, pressedFill, scale) => {
    await renderButton({ variant });

    expect(surface()).toMatchObject({ backgroundColor: fill, transform: [{ scale: 1 }] });
    expect(labelColor()).toBe(ink);

    await fireEvent(button(), 'pressIn');
    expect(surface()).toMatchObject({ backgroundColor: pressedFill, transform: [{ scale }] });
    expect(labelColor()).toBe(ink);

    await fireEvent(button(), 'pressOut');
    expect(surface()).toMatchObject({ backgroundColor: fill, transform: [{ scale: 1 }] });
  });

  it('drops the pressed look when it starts loading while held', async () => {
    const view = (loading: boolean) => (
      <ThemeProvider>
        <Button testID="b" label="Start workout" onPress={onPress} loading={loading} />
      </ThemeProvider>
    );
    await render(view(false));
    await fireEvent(button(), 'pressIn');

    await screen.rerender(view(true));

    expect(surface()).toMatchObject({ backgroundColor: palette.cta, transform: [{ scale: 1 }] });
  });

  it.each([
    ['sm', 36],
    ['md', 44],
    ['lg', 52],
  ] as const)('draws %s %i high inside a touch area of at least 44', async (size, height) => {
    await renderButton({ size });

    expect(surface().minHeight).toBe(height);
    expect(styleOf('b')).toMatchObject({ minHeight: 44, minWidth: 44 });
  });

  it('is 45% opaque, announced, and ignores presses when disabled', async () => {
    await renderButton({ disabled: true });

    expect(button()).toBeDisabled();
    expect(button()).not.toBeBusy();
    expect(surface().opacity).toBe(0.45);
    await fireEvent.press(button());
    expect(onPress).not.toHaveBeenCalled();
  });

  it('keeps its width, is announced as busy, and ignores presses while loading', async () => {
    await renderButton({ loading: true });

    expect(button()).toBeBusy();
    expect(button()).toBeDisabled();
    expect(surface().opacity).toBeUndefined();
    // The label stays in the layout, unseen, and the spinner lies over it.
    expect(
      screen.getByText('Start workout', { includeHiddenElements: true }),
    ).toHaveStyle({ opacity: 0 });
    expect(
      ReactNative.StyleSheet.flatten(
        screen.getByTestId('b-loading', { includeHiddenElements: true }).props.style,
      ).position,
    ).toBe('absolute');
    await fireEvent.press(button());
    expect(onPress).not.toHaveBeenCalled();
  });

  it('shows the 2px ink ring 3px away while focused', async () => {
    await renderButton();
    expect(surface().outlineWidth).toBeUndefined();

    await fireEvent(button(), 'focus', { target: {} });
    expect(surface()).toMatchObject({
      outlineStyle: 'solid',
      outlineColor: palette.ink,
      outlineWidth: 2,
      outlineOffset: 3,
    });

    await fireEvent(button(), 'blur');
    expect(surface().outlineWidth).toBeUndefined();
  });

  it.each([
    [true, 2],
    [false, undefined],
  ])('on web follows :focus-visible = %s', async (visible, width) => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    const matches = jest.fn(() => visible);
    await renderButton();

    await fireEvent(button(), 'focus', { target: { matches } });

    expect(matches).toHaveBeenCalledWith(':focus-visible');
    expect(surface().outlineWidth).toBe(width);
  });
});
