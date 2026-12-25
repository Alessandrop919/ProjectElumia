import { fireEvent, render, screen } from '@testing-library/react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { EmptyState, type EmptyStateProps } from '@/ui/primitives/EmptyState';

async function renderEmptyState(action?: EmptyStateProps['action']) {
  await render(
    <ThemeProvider>
      <EmptyState
        testID="empty"
        title="Nothing logged for dinner"
        description="Add a food to start."
        action={action}
      />
    </ThemeProvider>,
  );
}

describe('EmptyState', () => {
  it('shows the title as a heading, and the sentence', async () => {
    await renderEmptyState();

    expect(screen.getByRole('header', { name: 'Nothing logged for dinner' })).toBeOnTheScreen();
    expect(screen.getByText('Add a food to start.')).toBeOnTheScreen();
  });

  it('offers the action when there is one', async () => {
    const onPress = jest.fn();
    await renderEmptyState({ label: 'Log dinner', onPress });

    await fireEvent.press(screen.getByRole('button', { name: 'Log dinner' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('has no button without an action', async () => {
    await renderEmptyState();

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('hides the figure from screen readers', async () => {
    await renderEmptyState();

    expect(screen.queryByTestId('empty-figure')).toBeNull();
    expect(screen.getByTestId('empty-figure', { includeHiddenElements: true })).toBeTruthy();
  });
});
