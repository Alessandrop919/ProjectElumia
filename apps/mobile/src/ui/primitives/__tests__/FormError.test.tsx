import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { FormError } from '@/ui/primitives/FormError';
import { SPECTRUM } from '@/ui/tokens';

const MESSAGE = 'Unable to sign in.';
const platform = ReactNative.Platform.OS;
let announce: jest.SpyInstance;

const tree = (message: string | null, onDismiss?: () => void) => (
  <ThemeProvider>
    <FormError testID="e" message={message} onDismiss={onDismiss} />
  </ThemeProvider>
);
const region = () => screen.getByTestId('e-region');

describe('FormError', () => {
  beforeEach(() => {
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

  it('shows the message in dangerText, with no button unless it can be dismissed', async () => {
    await render(tree(MESSAGE));

    expect(screen.getByText(MESSAGE)).toHaveStyle({ color: SPECTRUM.light.dangerText });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('dismisses once per press', async () => {
    const onDismiss = jest.fn();
    await render(tree(MESSAGE, onDismiss));

    await fireEvent.press(screen.getByTestId('e-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it.each([null, '', '   '])('keeps an empty live region that takes no space for %j', async (empty) => {
    const { rerender } = await render(tree(empty, jest.fn()));

    expect(region()).toHaveProp('collapsable', false);
    expect(region()).toHaveProp('aria-live', 'polite');
    expect(region()).toHaveStyle({ position: 'absolute' });
    expect(screen.queryByTestId('e')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();

    await rerender(tree(MESSAGE));
    expect(region()).not.toHaveStyle({ position: 'absolute' });
  });

  it.each([
    ['ios', 1],
    ['android', 0],
    ['web', 0],
  ] as const)('on %s announces each failure %i times by itself', async (os, times) => {
    ReactNative.Platform.OS = os;
    const { rerender } = await render(tree(null));

    await rerender(tree(MESSAGE));
    await rerender(tree(MESSAGE));
    expect(announce).toHaveBeenCalledTimes(times);
  });
});
