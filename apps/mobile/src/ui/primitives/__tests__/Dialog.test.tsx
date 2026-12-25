import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { Dialog, type DialogProps } from '@/ui/primitives/Dialog';
import { deriveColors, PALETTES } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const derived = deriveColors(palette);
const onCancel = jest.fn();
const onConfirm = jest.fn();

async function renderDialog(props: Partial<DialogProps> = {}) {
  await render(
    <ThemeProvider>
      <Dialog
        testID="d"
        visible
        title="Discard this workout?"
        message="The sets you entered have not been saved."
        cancelLabel="Keep going"
        confirmLabel="Discard"
        onCancel={onCancel}
        onConfirm={onConfirm}
        {...props}
      />
    </ThemeProvider>,
  );
}

const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);

describe('Dialog', () => {
  beforeEach(() => {
    onCancel.mockClear();
    onConfirm.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the title, the sentence, and the safe action first', async () => {
    await renderDialog();

    expect(screen.getByRole('header', { name: 'Discard this workout?' })).toBeOnTheScreen();
    expect(screen.getByText('The sets you entered have not been saved.')).toBeOnTheScreen();
    expect(screen.getAllByRole('button').map((button) => button.props.accessibilityLabel)).toEqual(
      ['Keep going', 'Discard'],
    );
    expect(styleOf('d-surface').backgroundColor).toBe(palette.raised);
    expect(styleOf('d-backdrop').backgroundColor).toBe(derived.overlay);
  });

  it('renders nothing while closed', async () => {
    await renderDialog({ visible: false });

    expect(screen.queryByText('Discard this workout?')).toBeNull();
  });

  it('calls only the action that was pressed', async () => {
    await renderDialog();

    await fireEvent.press(screen.getByRole('button', { name: 'Keep going' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  // Android Back, and Escape on web, both arrive as the modal's close request.
  it('cancels once on a close request', async () => {
    await renderDialog();

    await fireEvent(screen.getByTestId('d'), 'requestClose');

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('ignores a press on the backdrop', async () => {
    await renderDialog();

    await fireEvent.press(screen.getByTestId('d-backdrop'));

    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it.each([
    [false, 'fade'],
    [true, 'none'],
  ])('with reduce motion %s animates with %s', async (reduceMotion, animationType) => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(reduceMotion);
    await renderDialog();

    expect(screen.getByTestId('d')).toHaveProp('animationType', animationType);
  });
});
