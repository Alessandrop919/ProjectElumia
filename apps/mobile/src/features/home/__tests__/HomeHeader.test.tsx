import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { HomeHeader, type HomeHeaderProps } from '@/features/home/HomeHeader';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { MIN_TOUCH_TARGET, PALETTES } from '@/ui/tokens';

const palette = PALETTES.aphelion;
const onSelectDate = jest.fn();
const onOpenProfile = jest.fn();

const renderHeader = (props: Partial<HomeHeaderProps> = {}) =>
  render(
    <ThemeProvider>
      <HomeHeader
        selectedDate={null}
        today="2026-12-25"
        onSelectDate={onSelectDate}
        avatarUri={null}
        displayName="Ada Lovelace"
        onOpenProfile={onOpenProfile}
        {...props}
      />
    </ThemeProvider>,
  );

const prevButton = () => screen.getByRole('button', { name: 'Previous day' });
const nextButton = () => screen.getByRole('button', { name: 'Next day' });
const dateButton = () => screen.getByTestId('home-date-button');
const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);

describe('HomeHeader', () => {
  const originalWindow = ReactNative.Dimensions.get('window');

  beforeEach(() => {
    onSelectDate.mockClear();
    onOpenProfile.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {
      ReactNative.Dimensions.set({ window: originalWindow });
    });
  });

  it('shows today with a non-button logo, disabled next arrow, and working previous arrow', async () => {
    await renderHeader({ selectedDate: null, today: '2026-12-25' });

    expect(screen.getByTestId('home-date-label')).toHaveTextContent('Friday, 25 December');
    expect(screen.getByTestId('home-logo')).toBeOnTheScreen();
    expect(screen.getByRole('image', { name: 'Elumia' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull();
    expect(screen.queryByTestId('home-back-to-today-button')).toBeNull();
    expect(screen.queryByTestId('home-logo-wordmark')).toBeNull();

    expect(prevButton()).toBeEnabled();
    expect(nextButton()).toBeDisabled();

    await fireEvent.press(nextButton());
    expect(onSelectDate).not.toHaveBeenCalled();

    await fireEvent.press(prevButton());
    expect(onSelectDate).toHaveBeenCalledTimes(1);
    expect(onSelectDate).toHaveBeenCalledWith('2026-12-24');

    await fireEvent.press(screen.getByRole('button', { name: 'Open profile' }));
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['equal to today', '2026-12-25'],
    ['just past today (future)', '2026-12-26'],
  ])('treats selectedDate %s as today and keeps next disabled', async (_label, selectedDate) => {
    await renderHeader({ selectedDate, today: '2026-12-25' });

    expect(screen.getByTestId('home-date-label')).toHaveTextContent('Friday, 25 December');
    expect(nextButton()).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull();

    await fireEvent.press(prevButton());
    expect(onSelectDate).toHaveBeenCalledWith('2026-12-24');
  });

  it('steps backward and forward across days, returning null when stepping back to today', async () => {
    const { rerender } = await renderHeader({
      selectedDate: '2026-12-23',
      today: '2026-12-25',
    });

    expect(screen.getByTestId('home-date-label')).toHaveTextContent('Wednesday, 23 December');
    expect(nextButton()).toBeEnabled();

    await fireEvent.press(nextButton());
    expect(onSelectDate).toHaveBeenLastCalledWith('2026-12-24');

    await rerender(
      <ThemeProvider>
        <HomeHeader
          selectedDate="2026-12-24"
          today="2026-12-25"
          onSelectDate={onSelectDate}
          avatarUri={null}
          displayName="Ada Lovelace"
          onOpenProfile={onOpenProfile}
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('home-date-label')).toHaveTextContent('Thursday, 24 December');
    await fireEvent.press(nextButton());
    expect(onSelectDate).toHaveBeenLastCalledWith(null);

    await rerender(
      <ThemeProvider>
        <HomeHeader
          selectedDate="2026-01-01"
          today="2026-12-25"
          onSelectDate={onSelectDate}
          avatarUri={null}
          displayName="Ada Lovelace"
          onOpenProfile={onOpenProfile}
        />
      </ThemeProvider>,
    );

    await fireEvent.press(prevButton());
    expect(onSelectDate).toHaveBeenLastCalledWith('2025-12-31');
  });

  it('turns the logo into a "Back to today" button with no visible text only on a past day', async () => {
    await renderHeader({ selectedDate: '2026-12-24', today: '2026-12-25' });

    const backToToday = screen.getByRole('button', { name: 'Back to today' });
    expect(backToToday).toBeOnTheScreen();
    expect(screen.queryByTestId('home-logo-wordmark')).toBeNull();
    expect(screen.queryByText('Back to today')).toBeNull();
    expect(screen.queryByText('Elumia')).toBeNull();
    expect(styleOf('home-back-to-today-button')).toMatchObject({
      width: MIN_TOUCH_TARGET,
      height: MIN_TOUCH_TARGET,
      flexShrink: 0,
    });

    await fireEvent(backToToday, 'focus', { target: {} });
    expect(styleOf('home-back-to-today-button')).toMatchObject({
      outlineWidth: 2,
      outlineOffset: 3,
      outlineColor: palette.ink,
    });
    await fireEvent(backToToday, 'blur');
    expect(styleOf('home-back-to-today-button').outlineWidth).toBe(0);

    await fireEvent.press(backToToday);
    expect(onSelectDate).toHaveBeenCalledTimes(1);
    expect(onSelectDate).toHaveBeenCalledWith(null);
  });

  it('opens the calendar from the date button, picks a past day or today, and disables future days', async () => {
    await renderHeader({ selectedDate: '2026-12-24', today: '2026-12-25' });

    expect(screen.queryByTestId('home-day-calendar-month')).toBeNull();
    expect(dateButton()).toBeCollapsed();

    await fireEvent.press(dateButton());
    expect(dateButton()).toBeExpanded();
    expect(screen.getByTestId('home-day-calendar-month')).toHaveTextContent('December 2026');
    expect(screen.getByTestId('home-day-calendar-day-2026-12-26')).toBeDisabled();

    await fireEvent.press(screen.getByTestId('home-day-calendar-day-2026-12-26'));
    expect(onSelectDate).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('home-day-calendar-day-2026-12-20'));
    expect(onSelectDate).toHaveBeenLastCalledWith('2026-12-20');
    expect(screen.queryByTestId('home-day-calendar-month')).toBeNull();

    await fireEvent.press(dateButton());
    await fireEvent.press(screen.getByTestId('home-day-calendar-day-2026-12-25'));
    expect(onSelectDate).toHaveBeenLastCalledWith(null);
    expect(screen.queryByTestId('home-day-calendar-month')).toBeNull();
  });

  it('fits date, arrows, logo, and avatar cleanly at 390px with large text', async () => {
    await act(async () => {
      ReactNative.Dimensions.set({
        window: { width: 390, height: 844, scale: 2, fontScale: 2 },
      });
    });

    await renderHeader({ selectedDate: '2026-09-30', today: '2026-12-25' });

    expect(screen.getByTestId('home-back-to-today-button')).toBeOnTheScreen();
    expect(screen.getByTestId('home-prev-day-button')).toBeOnTheScreen();
    expect(screen.getByTestId('home-date-button')).toBeOnTheScreen();
    expect(screen.getByTestId('home-next-day-button')).toBeOnTheScreen();
    expect(screen.getByTestId('home-open-profile-button')).toBeOnTheScreen();

    expect(styleOf('home-back-to-today-button')).toMatchObject({ flexShrink: 0 });
    expect(styleOf('home-prev-day-button')).toMatchObject({ flexShrink: 0 });
    expect(styleOf('home-next-day-button')).toMatchObject({ flexShrink: 0 });
    expect(styleOf('home-open-profile-button')).toMatchObject({ flexShrink: 0 });
    expect(styleOf('home-date-button')).toMatchObject({
      flex: 1,
      minWidth: 0,
      minHeight: MIN_TOUCH_TARGET,
    });
    expect(styleOf('home-date-label')).toMatchObject({ flexShrink: 1 });
    expect(screen.getByTestId('home-date-label')).toHaveProp('numberOfLines', 2);
    expect(screen.getByTestId('home-date-label')).toHaveProp('ellipsizeMode', 'tail');
    expect(screen.getByTestId('home-date-label')).toHaveTextContent('Wednesday, 30 September');
  });
});
