import { fireEvent, render, screen } from '@testing-library/react-native';

import { DayPicker, type PickerDay } from '@/features/observatory/DayPicker';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

const DAYS: PickerDay[] = [
  { date: '2026-12-24', status: 'completed', alignment_score: null },
  { date: '2026-12-25', status: 'in_progress', alignment_score: 64 },
  { date: '2026-12-26', status: 'future', alignment_score: null },
];

describe('DayPicker', () => {
  it('names each moon, marks the selected date, and reports a press', async () => {
    const onSelect = jest.fn();
    await render(
      <ThemeProvider>
        <DayPicker days={DAYS} selectedDate="2026-12-25" onSelect={onSelect} testIDPrefix="x-day" />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('x-day-2026-12-24').props.accessibilityLabel).toBe(
      'Thursday, no score',
    );
    expect(screen.getByTestId('x-day-2026-12-25').props.accessibilityLabel).toBe(
      'Friday, today, score 64 out of 100',
    );
    expect(screen.getByTestId('x-day-2026-12-26').props.accessibilityLabel).toBe(
      'Saturday, not here yet',
    );
    expect(screen.getByTestId('x-day-2026-12-25')).toBeSelected();
    expect(screen.getByTestId('x-day-2026-12-24')).not.toBeSelected();

    await fireEvent.press(screen.getByTestId('x-day-2026-12-24'));
    expect(onSelect).toHaveBeenCalledWith('2026-12-24');
  });
});
