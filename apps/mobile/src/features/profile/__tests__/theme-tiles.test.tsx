import { fireEvent, render, screen } from '@testing-library/react-native';

import { ThemeTiles } from '@/features/profile/ThemeTiles';
import { DARK_THEMES } from '@/features/theme/tokens';
import { PALETTES } from '@/ui/tokens';

function tiles(props: { disabled?: boolean; error?: string; onChange?: () => void } = {}) {
  return (
    <ThemeTiles
      testID="tiles"
      label="Dark theme"
      themes={DARK_THEMES}
      value="umbra"
      onChange={props.onChange ?? jest.fn()}
      disabled={props.disabled}
      error={props.error}
    />
  );
}

describe('ThemeTiles', () => {
  it('shows one radio per theme, with its own sky and a mark on the chosen one', async () => {
    await render(tiles());

    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.getByTestId('tiles-umbra')).toBeChecked();
    expect(screen.getByTestId('tiles-kepler')).not.toBeChecked();
    expect(screen.getByTestId('tiles-umbra-check', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('tiles-kepler-check', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('Kepler')).toBeTruthy();
    expect(screen.getByTestId('tiles-kepler-swatch', { includeHiddenElements: true })).toHaveStyle({
      backgroundColor: PALETTES.kepler.sky,
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('announces each theme with its reference', async () => {
    await render(tiles());

    expect(screen.getByRole('radio', { name: 'Kepler: Habitable-zone planets' })).toBeTruthy();
  });

  it('reports a new choice only', async () => {
    const onChange = jest.fn();
    await render(tiles({ onChange }));

    await fireEvent.press(screen.getByTestId('tiles-umbra'));
    expect(onChange).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('tiles-kepler'));
    expect(onChange).toHaveBeenCalledWith('kepler');
  });

  it('ignores presses when disabled', async () => {
    const onChange = jest.fn();
    await render(tiles({ disabled: true, onChange }));

    await fireEvent.press(screen.getByTestId('tiles-kepler'));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('tiles-kepler')).toBeDisabled();
  });

  it('announces the server error', async () => {
    await render(tiles({ error: 'Must be a valid dark space theme' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Must be a valid dark space theme');
  });
});
