import { fireEvent, render, screen } from '@testing-library/react-native';

import type { SelectOption } from '@/features/profile/preferences';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { SelectField, type SelectFieldProps } from '@/ui/primitives/SelectField';

const OPTIONS: readonly SelectOption[] = [
  { value: 'UTC', label: 'Coordinated Universal Time', code: 'UTC' },
  { value: 'Europe/Rome', label: 'Italy (Rome)', code: 'Europe/Rome', flag: '🇮🇹' },
  { value: 'America/Sao_Paulo', label: 'Brazil (São Paulo)', code: 'America/Sao_Paulo' },
];
const onChange = jest.fn();

const view = (props: Partial<SelectFieldProps> = {}) => (
  <ThemeProvider>
    <SelectField
      testID="f"
      label="Timezone"
      value="Europe/Rome"
      options={OPTIONS}
      onChange={onChange}
      {...props}
    />
  </ThemeProvider>
);

const open = () => fireEvent.press(screen.getByTestId('f'));
const search = (text: string) => fireEvent.changeText(screen.getByTestId('f-search'), text);
const option = (value: string) => screen.queryByTestId(`f-option-${value}`);

describe('SelectField', () => {
  beforeEach(() => onChange.mockClear());

  it('names the trigger with label and value and shows the code and hint', async () => {
    await render(view({ helperText: 'Used for your weekly summary.' }));

    expect(screen.getByLabelText('Timezone: Italy (Rome)')).toBe(screen.getByTestId('f'));
    expect(screen.getByTestId('f-code').props.children).toBe('Europe/Rome');
    expect(screen.getByText('Used for your weekly summary.')).toBeTruthy();
    expect(option('UTC')).toBeNull();
  });

  it('marks the current option with a check and reports another choice', async () => {
    await render(view());
    await open();

    expect(screen.getByTestId('f-option-Europe/Rome')).toBeChecked();
    expect(screen.getByTestId('f-option-Europe/Rome-check')).toBeTruthy();
    expect(screen.queryByTestId('f-option-UTC-check')).toBeNull();
    await fireEvent.press(screen.getByTestId('f-option-UTC'));

    expect(onChange).toHaveBeenCalledWith('UTC');
    expect(option('UTC')).toBeNull();
  });

  it('keeps the value when closed or when the current option is chosen again', async () => {
    await render(view());
    await open();
    await fireEvent.press(screen.getByTestId('f-sheet-backdrop'));
    expect(option('UTC')).toBeNull();

    await open();
    await fireEvent.press(screen.getByTestId('f-option-Europe/Rome'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('filters by label and code, ignoring case, accents, and underscores', async () => {
    await render(view());
    await open();

    await search('SAO PAULO');
    expect(option('America/Sao_Paulo')).toBeTruthy();
    expect(option('UTC')).toBeNull();

    await search('europe/');
    expect(option('Europe/Rome')).toBeTruthy();
    expect(option('America/Sao_Paulo')).toBeNull();

    await search('zzz');
    expect(screen.getByTestId('f-empty')).toBeTruthy();
  });

  it('starts each opening with an empty filter', async () => {
    await render(view());
    await open();
    await search('zzz');
    await fireEvent.press(screen.getByTestId('f-sheet-backdrop'));
    await open();

    expect(screen.getByTestId('f-search').props.value).toBe('');
    expect(option('UTC')).toBeTruthy();
  });

  it('has no filter unless searchable and shows an unknown value as it is', async () => {
    await render(view({ searchable: false, value: 'Mars/Base' }));

    expect(screen.getByTestId('f-label').props.children).toBe('Mars/Base');
    await open();
    expect(screen.queryByTestId('f-search')).toBeNull();
  });

  it('does not open while disabled', async () => {
    await render(view({ disabled: true }));
    await open();

    expect(option('UTC')).toBeNull();
    expect(screen.getByTestId('f')).toBeDisabled();
  });

  it('shows the error in place of the hint', async () => {
    await render(view({ helperText: 'Hint', error: 'Choose a timezone.' }));

    expect(screen.getByTestId('f-error').props.children).toBe('Choose a timezone.');
    expect(screen.queryByText('Hint')).toBeNull();
  });
});
