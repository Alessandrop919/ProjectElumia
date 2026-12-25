import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { LoadError } from '@/ui/primitives/LoadError';
import { PALETTES } from '@/ui/tokens';

const MESSAGE = 'Unable to load your meals.';
const onRetry = jest.fn();
const platform = ReactNative.Platform.OS;
let announce: jest.SpyInstance;

const tree = (message: string | null) => (
  <ThemeProvider>
    <LoadError testID="e" message={message} onRetry={onRetry} />
  </ThemeProvider>
);
const region = () => screen.getByTestId('e-region');

describe('LoadError', () => {
  beforeEach(() => {
    onRetry.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    announce = jest
      .spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
    announce.mockClear();
  });

  afterEach(() => {
    ReactNative.Platform.OS = platform;
    jest.restoreAllMocks();
  });

  it('shows the message in ink and retries once per press', async () => {
    await render(tree(MESSAGE));

    expect(screen.getByTestId('e')).toBeOnTheScreen();
    expect(screen.getByText(MESSAGE)).toHaveStyle({ color: PALETTES.aphelion.ink });
    expect(screen.getByRole('button', { name: 'Try again' })).toBe(screen.getByTestId('e-retry'));
    await fireEvent.press(screen.getByTestId('e-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps an empty live region that takes no space until something fails', async () => {
    const { rerender } = await render(tree(null));

    expect(region()).toHaveProp('collapsable', false);
    expect(region()).toHaveProp('role', 'status');
    expect(region()).toHaveProp('aria-live', 'polite');
    expect(region()).toHaveStyle({ position: 'absolute' });
    expect(screen.queryByTestId('e')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();

    await rerender(tree(MESSAGE));

    expect(region()).not.toHaveStyle({ position: 'absolute' });
    expect(screen.getByText(MESSAGE)).toBeOnTheScreen();
  });

  it.each([
    ['ios', 1],
    ['android', 0],
    ['web', 0],
  ] as const)('on %s announces each failure %i times by itself', async (os, times) => {
    ReactNative.Platform.OS = os;
    const { rerender } = await render(tree(null));
    expect(announce).not.toHaveBeenCalled();

    await rerender(tree(MESSAGE));
    await rerender(tree(MESSAGE));
    expect(announce).toHaveBeenCalledTimes(times);

    await rerender(tree(null));
    await rerender(tree(MESSAGE));
    expect(announce).toHaveBeenCalledTimes(times * 2);
  });
});
