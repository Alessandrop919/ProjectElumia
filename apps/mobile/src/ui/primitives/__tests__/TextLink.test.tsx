import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { TextLink } from '@/ui/primitives/TextLink';
import { PALETTES } from '@/ui/tokens';
import { deriveColors } from '@/ui/tokens/derived';

const style = () => ReactNative.StyleSheet.flatten(screen.getByTestId('l').props.style);

describe('TextLink', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is an underlined link in ink with a 44 target, and calls its handlers', async () => {
    const onPress = jest.fn();
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    await render(
      <ThemeProvider>
        <TextLink testID="l" label="Sign in" onPress={onPress} onFocus={onFocus} onBlur={onBlur} />
      </ThemeProvider>,
    );

    expect(screen.getByRole('link', { name: 'Sign in' })).toBe(screen.getByTestId('l'));
    expect(screen.getByText('Sign in')).toHaveStyle({
      color: PALETTES.aphelion.ink,
      textDecorationLine: 'underline',
    });
    expect(style()).toMatchObject({ minHeight: 44, minWidth: 44, outlineWidth: 0 });

    await fireEvent.press(screen.getByTestId('l'));
    expect(onPress).toHaveBeenCalledTimes(1);

    await fireEvent(screen.getByTestId('l'), 'focus', {});
    expect(style()).toMatchObject({ outlineWidth: 2, outlineColor: PALETTES.aphelion.ink });
    expect(onFocus).toHaveBeenCalledTimes(1);

    await fireEvent(screen.getByTestId('l'), 'blur', {});
    expect(style().outlineWidth).toBe(0);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('is shaded while pressed', async () => {
    await render(
      <ThemeProvider>
        <TextLink testID="l" label="Sign in" />
      </ThemeProvider>,
    );

    await fireEvent(screen.getByTestId('l'), 'pressIn', {});
    expect(style().backgroundColor).toBe(deriveColors(PALETTES.aphelion).pressed);
    await fireEvent(screen.getByTestId('l'), 'pressOut', {});
    expect(style().backgroundColor).toBeUndefined();
  });

  it('is dimmed and ignores presses when disabled', async () => {
    const onPress = jest.fn();
    await render(
      <ThemeProvider>
        <TextLink testID="l" label="Sign in" disabled onPress={onPress} />
      </ThemeProvider>,
    );

    expect(style().opacity).toBe(0.45);
    expect(screen.getByTestId('l')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('l'));
    expect(onPress).not.toHaveBeenCalled();
  });
});
