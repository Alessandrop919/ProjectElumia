import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { TextField, type TextFieldProps } from '@/ui/primitives/TextField';
import { PALETTES, SPECTRUM } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const spectrum = SPECTRUM.light;
const onChangeText = jest.fn();

const view = (props: Partial<TextFieldProps> = {}) => (
  <ThemeProvider>
    <TextField testID="f" label="Email" value="" onChangeText={onChangeText} {...props} />
  </ThemeProvider>
);

const input = () => screen.getByTestId('f');
const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);
const frame = () => styleOf('f-frame');

describe('TextField', () => {
  let announce: jest.SpyInstance;

  beforeEach(() => {
    onChangeText.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    announce = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is named by its label and draws a 1px control border with radius 14', async () => {
    await render(view());

    expect(screen.getByLabelText('Email')).toBe(input());
    expect(screen.getByText('Email')).toBeOnTheScreen();
    expect(frame()).toMatchObject({
      borderColor: palette.controlBorder,
      borderWidth: 1,
      borderRadius: 14,
      minHeight: 52,
    });
    expect(frame().height).toBeUndefined();
    expect(styleOf('f').height).toBeUndefined();
    expect(input()).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes another accessible name', async () => {
    await render(view({ accessibilityLabel: 'Work email' }));

    expect(screen.getByLabelText('Work email')).toBe(input());
  });

  it('links the hint to the field', async () => {
    await render(view({ helperText: 'We never share it.' }));

    const hint = screen.getByText('We never share it.');
    expect(input().props['aria-describedby']).toBe(hint.props.id);
    expect(input().props.accessibilityHint).toBe('We never share it.');
    expect(input().props['aria-invalid']).toBe(false);
    expect(announce).not.toHaveBeenCalled();
  });

  it('replaces the hint with the error, links it, and announces it when it appears', async () => {
    await render(view({ helperText: 'We never share it.' }));

    await screen.rerender(view({ helperText: 'We never share it.', error: 'Enter an email.' }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Enter an email.');
    expect(alert).toBe(screen.getByTestId('f-error'));
    expect(alert).toHaveStyle({ color: spectrum.dangerText });
    expect(screen.queryByText('We never share it.')).toBeNull();
    expect(frame().borderColor).toBe(spectrum.danger);
    expect(input().props['aria-describedby']).toBe(alert.props.id);
    expect(input().props['aria-invalid']).toBe(true);
    expect(input().props.accessibilityHint).toBe('Enter an email.');
    expect(announce.mock.calls).toEqual([['Enter an email.']]);
  });

  it('leaves the announcement to the alert on web', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');

    await render(view({ error: 'Enter an email.' }));

    expect(screen.getByRole('alert')).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();
  });

  it.each([undefined, null, '', '   '])('has no error for %j', async (error) => {
    await render(view({ error }));

    expect(screen.queryByRole('alert')).toBeNull();
    expect(input().props['aria-invalid']).toBe(false);
    expect(input().props['aria-describedby']).toBeUndefined();
    expect(frame().borderColor).toBe(palette.controlBorder);
  });

  it('takes another test id for the error', async () => {
    await render(view({ error: 'x', errorTestID: 'email-error' }));

    expect(screen.getByTestId('email-error')).toHaveTextContent('x');
  });

  it('empties the field and keeps focus in it from a 44x44 named button', async () => {
    await render(view({ clearable: true, value: 'a' }));

    const clear = screen.getByRole('button', { name: 'Clear Email' });
    expect(clear).toHaveStyle({ width: 44, height: 44 });
    // The jest preset puts its `focus` mock on the prototype.
    const { focus } = ReactNative.TextInput.prototype as unknown as { focus: jest.Mock };
    focus.mockClear();
    await fireEvent.press(clear);

    expect(onChangeText.mock.calls).toEqual([['']]);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['empty', { clearable: true, value: '' }],
    ['not editable', { clearable: true, value: 'a', editable: false }],
    ['not clearable', { value: 'a' }],
  ])('has no clear button when %s', async (_, props) => {
    await render(view(props));

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is 45% opaque and announced as disabled when not editable', async () => {
    await render(view({ editable: false }));

    expect(input()).toBeDisabled();
    expect(input().props.editable).toBe(false);
    expect(screen.toJSON()).toHaveStyle({ opacity: 0.45 });
  });

  it('shows the 2px ink ring 3px away while focused, with no ring of its own', async () => {
    await render(view());
    expect(frame().outlineWidth).toBeUndefined();
    expect(styleOf('f').outlineWidth).toBe(0);

    await fireEvent(input(), 'focus');
    expect(frame()).toMatchObject({
      outlineStyle: 'solid',
      outlineColor: palette.ink,
      outlineWidth: 2,
      outlineOffset: 3,
    });

    await fireEvent(input(), 'blur');
    expect(frame().outlineWidth).toBeUndefined();
  });

  it('passes keyboard, autofill, secure entry, submit, and length options through', async () => {
    const options = {
      placeholder: 'you@example.com',
      secureTextEntry: true,
      autoCapitalize: 'words',
      autoComplete: 'email',
      autoCorrect: true,
      keyboardType: 'email-address',
      textContentType: 'emailAddress',
      returnKeyType: 'done',
      maxLength: 40,
    } as const;
    const onSubmitEditing = jest.fn();
    await render(view({ ...options, onSubmitEditing }));

    expect(input().props).toMatchObject(options);
    await fireEvent(input(), 'submitEditing');
    expect(onSubmitEditing).toHaveBeenCalledTimes(1);
    await fireEvent.changeText(input(), 'a');
    expect(onChangeText).toHaveBeenCalledWith('a');
  });

  it('does not capitalize or correct unless asked', async () => {
    await render(view());

    expect(input().props).toMatchObject({ autoCapitalize: 'none', autoCorrect: false });
  });
});
