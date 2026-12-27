import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { IconButton, type IconButtonProps } from '@/ui/primitives/IconButton';
import { deriveColors, PALETTES } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const derived = deriveColors(palette);
const onPress = jest.fn();

async function renderButton(props: Partial<IconButtonProps> = {}) {
  await render(
    <ThemeProvider>
      <IconButton testID="b" icon="plus" label="Add to dinner" onPress={onPress} {...props} />
    </ThemeProvider>,
  );
}

const button = () => screen.getByRole('button');
const surface = () =>
  ReactNative.StyleSheet.flatten(screen.getByTestId('b-surface').props.style);

describe('IconButton', () => {
  beforeEach(() => {
    onPress.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is a 44 by 44 button named by its label', async () => {
    await renderButton();

    expect(screen.getByRole('button', { name: 'Add to dinner' })).toBeEnabled();
    expect(button()).toHaveStyle({ width: 44, height: 44 });
    expect(surface()).toMatchObject({ width: 44, height: 44, backgroundColor: derived.fill });
    await fireEvent.press(button());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('changes its fill while pressed', async () => {
    await renderButton();

    await fireEvent(button(), 'pressIn');
    expect(surface().backgroundColor).toBe(derived.pressed);
    await fireEvent(button(), 'pressOut');
    expect(surface().backgroundColor).toBe(derived.fill);
  });

  it('shows the focus ring only while focused', async () => {
    await renderButton();

    await fireEvent(button(), 'focus');
    expect(surface()).toMatchObject({ outlineColor: palette.ink, outlineWidth: 2 });
    await fireEvent(button(), 'blur');
    expect(surface().outlineWidth).toBeUndefined();
  });

  it('ignores presses and is announced as disabled', async () => {
    await renderButton({ disabled: true });

    expect(button()).toBeDisabled();
    expect(surface().opacity).toBe(0.45);
    await fireEvent.press(button());
    expect(onPress).not.toHaveBeenCalled();
  });
});
