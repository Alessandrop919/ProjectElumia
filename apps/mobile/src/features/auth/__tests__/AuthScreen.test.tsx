import { render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { AuthScreen } from '@/features/auth/AuthScreen';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

jest.mock('expo-router', () => ({ useSegments: jest.fn(() => ['(auth)', 'login']) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const tree = (art?: React.ReactNode) => (
  <ThemeProvider>
    <AuthScreen testID="a" title="Sign in" sentence="One sentence." art={art}>
      <ReactNative.Text>Form</ReactNative.Text>
    </AuthScreen>
  </ThemeProvider>
);

/** Logo, art, heading, sentence, and content, in the order they are read. */
const order = () => JSON.stringify(screen.toJSON());

describe('AuthScreen', () => {
  it('draws logo, art, heading, sentence, and content in this order', async () => {
    await render(tree(<ReactNative.Text>Art</ReactNative.Text>));

    expect(screen.getByRole('header', { name: 'Sign in' })).toBeOnTheScreen();
    const text = order();
    const positions = ['elumia-logo', '"Art"', '"Sign in"', '"One sentence."', '"Form"'].map((part) =>
      text.indexOf(part),
    );
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions[0]).toBeGreaterThanOrEqual(0);
  });

  it('is centered on a wide window', async () => {
    const original = ReactNative.Dimensions.get('window');
    ReactNative.Dimensions.set({ window: { ...original, width: 960 } });
    await render(tree());

    expect(
      ReactNative.StyleSheet.flatten(screen.getByTestId('a-scroll').props.contentContainerStyle)
        .justifyContent,
    ).toBe('center');
    ReactNative.Dimensions.set({ window: original });
  });

  it('works without art', async () => {
    await render(tree());

    expect(screen.queryByText('Art')).toBeNull();
    expect(screen.getByText('Form')).toBeOnTheScreen();
  });
});
