import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { Avatar, type AvatarProps } from '@/ui/primitives/Avatar';
import { deriveColors, PALETTES } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const derived = deriveColors(palette);

const avatar = (props: Partial<AvatarProps> = {}) => (
  <ThemeProvider>
    <Avatar testID="a" uri="https://example.test/a.png" name="Ada Lovelace" {...props} />
  </ThemeProvider>
);

const imageStyle = () => ReactNative.StyleSheet.flatten(screen.getByTestId('a-image').props.style);

describe('Avatar', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([null, undefined, '', '   '])('shows initials on fill for the URL %j', async (uri) => {
    await render(avatar({ uri }));

    expect(screen.queryByTestId('a-image')).toBeNull();
    expect(screen.getByTestId('a-initials')).toHaveTextContent('AL');
    expect(screen.getByTestId('a-initials')).toHaveStyle({ color: palette.ink });
    expect(screen.getByRole('image', { name: 'Ada Lovelace avatar' })).toHaveStyle({
      width: 44,
      height: 44,
      backgroundColor: derived.fill,
    });
  });

  it('keeps the initials until the image has loaded', async () => {
    await render(avatar());

    expect(screen.getByTestId('a-initials')).toBeOnTheScreen();
    expect(imageStyle().opacity).toBe(0);

    await fireEvent(screen.getByTestId('a-image'), 'load');
    expect(screen.queryByTestId('a-initials')).toBeNull();
    expect(imageStyle().opacity).toBeUndefined();
  });

  it('shows the initials when the image fails', async () => {
    await render(avatar());

    await fireEvent(screen.getByTestId('a-image'), 'error', { error: 'not found' });
    expect(screen.queryByTestId('a-image')).toBeNull();
    expect(screen.getByTestId('a-initials')).toHaveTextContent('AL');
  });

  it('tries again when the URL changes, also back to one that failed', async () => {
    const { rerender } = await render(avatar());
    await fireEvent(screen.getByTestId('a-image'), 'error', { error: 'not found' });

    await rerender(avatar({ uri: 'https://example.test/b.png' }));
    expect(screen.getByTestId('a-image')).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('a-image'), 'load');
    expect(screen.queryByTestId('a-initials')).toBeNull();

    await rerender(avatar());
    expect(screen.getByTestId('a-image')).toBeOnTheScreen();
    expect(screen.getByTestId('a-initials')).toBeOnTheScreen();
  });

  it.each(['', '   '])('has a neutral name and a placeholder for the name %j', async (name) => {
    await render(avatar({ uri: null, name }));

    expect(screen.getByRole('image', { name: 'User avatar' })).toBeOnTheScreen();
    expect(screen.getByTestId('a-initials')).toHaveTextContent('?');
  });
});
