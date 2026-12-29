import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { DayCalendarSheet, type DayCalendarSheetProps } from '@/features/home/DayCalendarSheet';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { PALETTES } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const onSelect = jest.fn();
const onClose = jest.fn();

const renderSheet = (props: Partial<DayCalendarSheetProps> = {}) =>
  render(
    <ThemeProvider>
      <DayCalendarSheet
        testID="cal"
        visible
        selectedDate="2026-12-10"
        today="2026-12-15"
        onSelect={onSelect}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>,
  );

const day = (iso: string) => screen.getByTestId(`cal-day-${iso}`);
const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);
const prevButton = () => screen.getByRole('button', { name: 'Previous month' });
const nextButton = () => screen.getByRole('button', { name: 'Next month' });
const onWeb = () => jest.replaceProperty(ReactNative.Platform, 'OS', 'web');

const keyDown = async (iso: string, key: string, modifiers = {}) => {
  const preventDefault = jest.fn();
  await fireEvent(day(iso), 'keyDown', { key, preventDefault, ...modifiers });
  return preventDefault;
};

describe('DayCalendarSheet', () => {
  beforeEach(() => {
    onSelect.mockClear();
    onClose.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders nothing when closed', async () => {
    await renderSheet({ visible: false });

    expect(screen.queryByTestId('cal-month')).toBeNull();
  });

  it('draws a Monday-first month with full accessible dates and today label', async () => {
    await renderSheet({ selectedDate: '2026-12-10', today: '2026-12-15' });

    expect(screen.getByTestId('cal-month')).toHaveTextContent('December 2026');
    expect(day('2026-12-10')).toHaveProp('accessibilityLabel', 'Thursday 10 December 2026');
    expect(day('2026-12-15')).toHaveProp('accessibilityLabel', 'Tuesday 15 December 2026, today');
    expect(day('2026-12-10')).toBeSelected();
    expect(day('2026-12-15')).not.toBeSelected();

    // First row of December 2026 (starts Tuesday): 1 blank (Mon), then Dec 1..6.
    const grid = screen.getByTestId('cal-grid');
    const firstWeekRow = grid.children[1] as { children: { props: Record<string, unknown> }[] };
    expect(firstWeekRow.children).toHaveLength(7);
    expect(firstWeekRow.children[0].props.testID).toBeUndefined();
    expect(firstWeekRow.children[0].props['aria-hidden']).toBe(true);
    expect(firstWeekRow.children[1].props.testID).toBe('cal-day-2026-12-01');
  });

  it('handles February in a leap year and in a non-leap year', async () => {
    const { rerender } = await renderSheet({
      selectedDate: '2024-02-29',
      today: '2026-12-15',
    });

    expect(screen.getByTestId('cal-month')).toHaveTextContent('February 2024');
    expect(day('2024-02-29')).toBeEnabled();
    expect(day('2024-02-29')).toHaveProp('accessibilityLabel', 'Thursday 29 February 2024');

    await fireEvent.press(day('2024-02-29'));
    expect(onSelect).toHaveBeenCalledWith('2024-02-29');
    expect(onClose).toHaveBeenCalledTimes(1);

    await rerender(
      <ThemeProvider>
        <DayCalendarSheet
          testID="cal"
          visible={false}
          selectedDate="2025-02-28"
          today="2026-12-15"
          onSelect={onSelect}
          onClose={onClose}
        />
      </ThemeProvider>,
    );
    await rerender(
      <ThemeProvider>
        <DayCalendarSheet
          testID="cal"
          visible
          selectedDate="2025-02-28"
          today="2026-12-15"
          onSelect={onSelect}
          onClose={onClose}
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('cal-month')).toHaveTextContent('February 2025');
    expect(day('2025-02-28')).toBeEnabled();
    expect(screen.queryByTestId('cal-day-2025-02-29')).toBeNull();
  });

  it('places the 1st in Sunday column with 6 leading blanks for a month starting on Sunday', async () => {
    // March 2026 starts on Sunday (31 days -> 6 week rows).
    await renderSheet({ selectedDate: '2026-03-15', today: '2026-12-15' });

    expect(screen.getByTestId('cal-month')).toHaveTextContent('March 2026');
    const grid = screen.getByTestId('cal-grid');
    // 1 weekday header row + 6 week rows.
    expect(grid.children).toHaveLength(7);
    const firstWeekRow = grid.children[1] as { children: { props: Record<string, unknown> }[] };
    expect(firstWeekRow.children).toHaveLength(7);
    for (let col = 0; col < 6; col += 1) {
      expect(firstWeekRow.children[col].props.testID).toBeUndefined();
      expect(firstWeekRow.children[col].props['aria-hidden']).toBe(true);
    }
    expect(firstWeekRow.children[6].props.testID).toBe('cal-day-2026-03-01');
    expect(day('2026-03-31')).toBeOnTheScreen();
  });

  it('crosses year boundaries backward and forward', async () => {
    await renderSheet({ selectedDate: '2026-01-10', today: '2026-12-15' });

    expect(screen.getByTestId('cal-month')).toHaveTextContent('January 2026');

    await fireEvent.press(prevButton());
    expect(screen.getByTestId('cal-month')).toHaveTextContent('December 2025');
    expect(day('2025-12-31')).toBeEnabled();

    await fireEvent.press(nextButton());
    expect(screen.getByTestId('cal-month')).toHaveTextContent('January 2026');
  });

  it('allows selecting today and past days, while disabling future days', async () => {
    await renderSheet({ selectedDate: '2026-12-10', today: '2026-12-15' });

    expect(day('2026-12-15')).toBeEnabled();
    expect(day('2026-12-16')).toBeDisabled();
    expect(styleOf('cal-day-2026-12-16-ring').opacity).toBe(0.45);

    await fireEvent.press(day('2026-12-16'));
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    await fireEvent.press(day('2026-12-15'));
    expect(onSelect).toHaveBeenCalledWith('2026-12-15');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['enabled on last day before a month containing today', '2026-11-15', '2026-12-01', true],
    ['disabled when today is the 1st of the displayed month', '2026-12-01', '2026-12-01', false],
    ['disabled when today is the last day of the displayed month', '2026-11-20', '2026-11-30', false],
  ])('next month button is %s', async (_name, selectedDate, today, expectedEnabled) => {
    await renderSheet({ selectedDate, today });

    if (expectedEnabled) {
      expect(nextButton()).toBeEnabled();
      await fireEvent.press(nextButton());
      expect(screen.getByTestId('cal-month')).toHaveTextContent('December 2026');
    } else {
      expect(nextButton()).toBeDisabled();
      const initialMonth = screen.getByTestId('cal-month').props.children;
      await fireEvent.press(nextButton());
      expect(screen.getByTestId('cal-month')).toHaveTextContent(String(initialMonth));
    }
  });

  it('distinguishes today and selected date by shape as well as color', async () => {
    const { rerender } = await renderSheet({
      selectedDate: '2026-12-10',
      today: '2026-12-15',
    });

    // Selected (not today): filled circle, no today ring border.
    expect(styleOf('cal-day-2026-12-10-surface').backgroundColor).toBe(palette.cta);
    expect(styleOf('cal-day-2026-12-10-ring').borderWidth).toBeUndefined();
    expect(screen.getByText('10')).toHaveStyle({ color: palette.onCta });

    // Today (not selected): ring border, no filled circle.
    expect(styleOf('cal-day-2026-12-15-ring')).toMatchObject({
      borderWidth: 1,
      borderColor: palette.controlBorder,
    });
    expect(styleOf('cal-day-2026-12-15-surface').backgroundColor).toBeUndefined();
    expect(screen.getByText('15')).toHaveStyle({ color: palette.ink });

    // Both today and selected: ring border AND filled circle.
    await rerender(
      <ThemeProvider>
        <DayCalendarSheet
          testID="cal"
          visible
          selectedDate="2026-12-15"
          today="2026-12-15"
          onSelect={onSelect}
          onClose={onClose}
        />
      </ThemeProvider>,
    );

    expect(styleOf('cal-day-2026-12-15-ring')).toMatchObject({
      borderWidth: 1,
      borderColor: palette.controlBorder,
    });
    expect(styleOf('cal-day-2026-12-15-surface').backgroundColor).toBe(palette.cta);
  });

  it('resets the displayed month to selectedDate when reopened', async () => {
    const { rerender } = await renderSheet({
      selectedDate: '2026-12-10',
      today: '2026-12-15',
    });

    await fireEvent.press(prevButton());
    expect(screen.getByTestId('cal-month')).toHaveTextContent('November 2026');

    await rerender(
      <ThemeProvider>
        <DayCalendarSheet
          testID="cal"
          visible={false}
          selectedDate="2026-12-10"
          today="2026-12-15"
          onSelect={onSelect}
          onClose={onClose}
        />
      </ThemeProvider>,
    );
    await rerender(
      <ThemeProvider>
        <DayCalendarSheet
          testID="cal"
          visible
          selectedDate="2026-12-10"
          today="2026-12-15"
          onSelect={onSelect}
          onClose={onClose}
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('cal-month')).toHaveTextContent('December 2026');
  });

  describe('on web', () => {
    it('maintains one roving tab stop and supports arrow keys and Space', async () => {
      onWeb();
      await renderSheet({ selectedDate: '2026-12-10', today: '2026-12-15' });
      const focus = jest.spyOn(ReactNative.View.prototype as unknown as { focus(): void }, 'focus');
      focus.mockClear();

      expect(day('2026-12-10')).toHaveProp('tabIndex', 0);
      expect(day('2026-12-11')).toHaveProp('tabIndex', -1);

      const preventRight = await keyDown('2026-12-10', 'ArrowRight');
      expect(preventRight).toHaveBeenCalled();
      expect(focus.mock.contexts[0]).toHaveProperty(
        'props.accessibilityLabel',
        'Friday 11 December 2026',
      );
      expect(day('2026-12-11')).toHaveProp('tabIndex', 0);
      expect(day('2026-12-10')).toHaveProp('tabIndex', -1);

      await keyDown('2026-12-11', 'ArrowUp');
      expect(day('2026-12-04')).toHaveProp('tabIndex', 0);

      await keyDown('2026-12-04', 'ArrowDown');
      expect(day('2026-12-11')).toHaveProp('tabIndex', 0);

      await keyDown('2026-12-11', ' ');
      expect(onSelect).toHaveBeenCalledWith('2026-12-11');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('crosses month and year boundaries with arrow keys and stops at today', async () => {
      onWeb();
      await renderSheet({ selectedDate: '2026-01-01', today: '2026-01-01' });
      const focus = jest.spyOn(ReactNative.View.prototype as unknown as { focus(): void }, 'focus');
      focus.mockClear();

      // Blocked from moving into future day (today + 1).
      const preventFuture = await keyDown('2026-01-01', 'ArrowRight');
      expect(preventFuture).toHaveBeenCalled();
      expect(focus).not.toHaveBeenCalled();
      expect(day('2026-01-01')).toHaveProp('tabIndex', 0);

      // Crosses Jan -> Dec year boundary backward.
      await keyDown('2026-01-01', 'ArrowLeft');
      expect(screen.getByTestId('cal-month')).toHaveTextContent('December 2025');
      expect(day('2025-12-31')).toHaveProp('tabIndex', 0);
      expect(focus.mock.contexts.at(-1)).toHaveProperty(
        'props.accessibilityLabel',
        'Wednesday 31 December 2025',
      );

      // Crosses Dec -> Jan year boundary forward back to today.
      await keyDown('2025-12-31', 'ArrowRight');
      expect(screen.getByTestId('cal-month')).toHaveTextContent('January 2026');
      expect(day('2026-01-01')).toHaveProp('tabIndex', 0);
    });

    it.each([
      ['Tab', {}],
      ['Enter', {}],
      ['ArrowLeft', { altKey: true }],
      ['ArrowRight', { ctrlKey: true }],
      ['ArrowDown', { metaKey: true }],
      ['ArrowUp', { shiftKey: true }],
    ])('leaves %s %j to the browser', async (key, modifiers) => {
      onWeb();
      await renderSheet({ selectedDate: '2026-12-10', today: '2026-12-15' });

      const preventDefault = await keyDown('2026-12-10', key, modifiers);

      expect(preventDefault).not.toHaveBeenCalled();
      expect(onSelect).not.toHaveBeenCalled();
    });
  });

  it('shows the focus ring only on the focused day and leaves tabIndex unset on native', async () => {
    await renderSheet({ selectedDate: '2026-12-10', today: '2026-12-15' });

    expect(day('2026-12-10').props.tabIndex).toBeUndefined();

    await fireEvent(day('2026-12-10'), 'focus', { target: {} });
    expect(styleOf('cal-day-2026-12-10-ring')).toMatchObject({
      outlineWidth: 2,
      outlineOffset: 3,
      outlineColor: palette.ink,
    });
    expect(styleOf('cal-day-2026-12-11-ring').outlineWidth).toBeUndefined();

    await fireEvent(day('2026-12-10'), 'blur');
    expect(styleOf('cal-day-2026-12-10-ring').outlineWidth).toBeUndefined();
  });
});
