import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useRouter, useSegments } from 'expo-router';
import * as ReactNative from 'react-native';

import RootLayout from '@/app/_layout';
import KitRoute from '@/app/(auth)/kit';
import { clearCachedAppearance, readCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { MUSCLE_GROUP_OPTIONS } from '@/features/workouts/exercise-options';
import { PALETTES, SPECTRUM } from '@/ui/tokens';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    Redirect: ({ href }: { href: string }) => <Text testID="redirect">{href}</Text>,
    Slot: () => null,
    useRouter: jest.fn(),
    useFocusEffect: (effect: () => void) => {
      const { useEffect } = jest.requireActual('react');
      useEffect(effect, [effect]);
    },
    // The dock reads the segments to know where to hide.
    useSegments: jest.fn(() => ['(auth)', 'kit']),
    usePathname: jest.fn(() => '/kit'),
  };
});

// The provider renders its children only after the native side reports insets.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const THEME_IDS = Object.keys(PALETTES);
// Other sections have radios too.
const THEME_RADIO = / theme$/;

async function renderKit() {
  await render(
    <ThemeProvider>
      <KitRoute />
    </ThemeProvider>,
  );
}

const originalWindow = ReactNative.Dimensions.get('window');

const setWindowWidth = (width: number) =>
  ReactNative.Dimensions.set({ window: { ...originalWindow, width } });

const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);

describe('Kit screen', () => {
  beforeEach(async () => {
    await clearCachedAppearance();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    setWindowWidth(390);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the header and the sections in order, with all nine type roles', async () => {
    await renderKit();

    expect(
      screen.getAllByRole('header').map((header) => header.props.children),
    ).toEqual(['Light is what you have done', 'Sky', 'Sky background', 'Spectrum', 'Typography', 'Icons', 'Button', 'Icon button', 'Text field', 'Select field', 'Stepper', 'Chips', 'Segmented control', 'Dialog', 'Bottom sheet', 'Toast', 'Skeleton', 'Load error', 'Form error', 'Text link', 'Avatar', 'Day planet', 'Macro orbits', 'Set stars', 'Exercise trend', 'Trend', 'Moon phases', 'Access screen', 'Sign in', 'Empty state', 'Nothing logged for dinner', 'Logo', 'Dock', 'Quick log sheet', 'Active workout pill', 'Screen', 'Home day', 'Calories and macros today', 'Home meals', 'Meals', 'Home workout', 'Next in your rotation', 'Home week', 'This week', 'Briefing score', 'Weekly alignment', 'Briefing pillars', 'Training', 'Nutrition', 'Recovery', 'Briefing days', 'Days', 'Briefing targets', 'Log food', 'Apply saved meal', 'Food lookup', 'Search and scan', 'Custom foods', 'Open Food Facts', 'Custom food form', 'Saved meal food picker', 'Saved meal items', 'Macro totals', 'Items', 'Saved meal editor', 'Macro totals', 'Items', 'Exercise artwork', 'Custom exercise', 'Exercise picker', 'Exercise history', 'History', 'Template exercise block', 'Barbell bench press', 'Rowing machine', 'Workout exercise block', 'Incline dumbbell press', 'Treadmill run', 'Workout history', 'Workout templates', 'Import status', 'Theme tiles', 'Avatar section', 'Ada Lovelace', 'Preferences section', 'You', 'Rest timer', 'Meal figures', 'Muscle figures', 'Empty figures']);
    expect(screen.getAllByTestId(/^kit-type-/)).toHaveLength(9);
  });

  it('shows every muscle group figure with its label in the Muscle figures section', async () => {
    await renderKit();

    for (const { value, label } of MUSCLE_GROUP_OPTIONS) {
      expect(screen.getByTestId(`kit-muscle-figure-${value}-48`)).toHaveTextContent(label);
    }
  });

  it('shows all five empty figures and a photoless FoodThumb in the Empty figures section', async () => {
    await renderKit();

    for (const [kind, label] of [
      ['horizon', 'Horizon Ring'],
      ['logbook', 'Open Logbook'],
      ['workouts', 'No workouts'],
      ['foods', 'No foods'],
      ['meals', 'No meals'],
    ] as const) {
      expect(screen.getByTestId(`kit-empty-figure-${kind}`)).toHaveTextContent(label);
    }
    expect(screen.getByTestId('kit-food-thumb-empty-drawing', { includeHiddenElements: true })).toBeTruthy();
  });

  it('opens and closes the template editor view', async () => {
    await renderKit();
    expect(screen.queryByTestId('template-save-button')).toBeNull();

    await fireEvent.press(screen.getByTestId('kit-template-editor-toggle'));
    expect(screen.getByTestId('template-name-input')).toHaveProp('value', 'Push day');
    expect(screen.getByTestId('template-save-button')).toBeEnabled();

    await fireEvent.press(screen.getByTestId('kit-template-editor-toggle'));
    expect(screen.queryByTestId('template-save-button')).toBeNull();
  });

  it('opens and closes the workout editor view', async () => {
    await renderKit();
    expect(screen.queryByTestId('workout-save-button')).toBeNull();

    await fireEvent.press(screen.getByTestId('kit-workout-editor-toggle'));
    expect(screen.getByTestId('workout-title-input')).toHaveProp('value', 'Push day');
    expect(screen.getByTestId('workout-save-button')).toBeEnabled();

    await fireEvent.press(screen.getByTestId('kit-workout-editor-toggle'));
    expect(screen.queryByTestId('workout-save-button')).toBeNull();
  });

  it('opens and closes the session detail view', async () => {
    await renderKit();
    expect(screen.queryByTestId('workout-detail-title')).toBeNull();

    await fireEvent.press(screen.getByTestId('kit-session-detail-toggle'));
    expect(screen.getByTestId('workout-detail-title')).toHaveTextContent('Push day');
    expect(screen.getByTestId('workout-detail-block-0-set-pr-1')).toHaveTextContent('★');
    expect(screen.getByTestId('workout-detail-block-0-sets')).toHaveTextContent(
      '8 × 70 · 8 × 80 kg ★ RPE 8.5',
    );

    await fireEvent.press(screen.getByTestId('kit-session-detail-toggle'));
    expect(screen.queryByTestId('workout-detail-title')).toBeNull();
  });

  it('opens and closes the workout history and templates', async () => {
    await renderKit();
    expect(screen.queryByTestId('history-filter')).toBeNull();

    await fireEvent.press(screen.getByTestId('kit-workout-history-toggle'));
    await waitFor(() => expect(screen.getByTestId('history-session-kit-history-session')).toBeTruthy());
    expect(screen.getByTestId('history-external-kit-run')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('kit-workout-templates-toggle'));
    await waitFor(() => expect(screen.getByTestId('template-card-push')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('kit-workout-history-toggle'));
    expect(screen.queryByTestId('history-filter')).toBeNull();
  });

  it('reads the trend samples with a detail and with a duration', async () => {
    await renderKit();
    const value = () => screen.getByTestId('kit-trend-value');
    const date = () => screen.getByTestId('kit-trend-date');
    expect(value()).toHaveTextContent('80 kg');
    expect(date()).toHaveTextContent('25 Dec · 6 reps · personal record');

    await fireEvent.press(screen.getByTestId('kit-trend-sample-time'));
    expect(value()).toHaveTextContent('25:00');
    expect(screen.getByTestId('kit-trend-chart')).toHaveProp(
      'accessibilityLabel',
      'Plank, best set per session',
    );
  });

  it('shows the trend section with its sample request', async () => {
    await renderKit();

    await waitFor(() =>
      expect(screen.getByTestId('kit-trend-section-value')).toHaveTextContent('80 kg'),
    );
    expect(screen.getByText('Weight of the best set, last 3 sessions')).toBeTruthy();
    expect(screen.getByTestId('kit-trend-section-chart')).toHaveProp(
      'accessibilityLabel',
      'Barbell bench press, weight of the best set',
    );
  });

  it('extends, skips, and restarts the rest timer', async () => {
    await renderKit();
    const time = () => screen.getByTestId('kit-rest-timer-time');
    expect(time()).toHaveTextContent('01:12 rest');

    await fireEvent.press(screen.getByTestId('kit-rest-timer-extend'));
    expect(time()).toHaveTextContent('01:27 rest');
    await fireEvent.press(screen.getByTestId('kit-rest-timer-skip'));
    expect(screen.queryByTestId('kit-rest-timer')).toBeNull();
    await fireEvent.press(screen.getByTestId('kit-rest-timer-start'));
    expect(time()).toHaveTextContent('01:30 rest');
  });

  it('shows the four button variants, three sizes, disabled, and loading', async () => {
    await renderKit();

    for (const id of ['primary', 'secondary', 'ghost', 'danger', 'sm', 'md', 'lg']) {
      expect(screen.getByTestId(`kit-button-${id}`)).toBeEnabled();
    }
    expect(screen.getByTestId('kit-button-disabled')).toBeDisabled();
    expect(screen.getByTestId('kit-button-loading')).toBeBusy();
  });

  it('shows text fields at rest, clearable, in error, disabled, and secure', async () => {
    await renderKit();

    expect(screen.getByText('Shown on your profile.')).toBeOnTheScreen();
    expect(screen.getByTestId('kit-field-error-error')).toHaveTextContent(
      'Enter a full email address.',
    );
    expect(screen.getByTestId('kit-field-disabled')).toBeDisabled();
    expect(screen.getByTestId('kit-field-secure')).toHaveProp('secureTextEntry', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Clear Exercise' }));
    expect(screen.getByTestId('kit-field-clearable')).toHaveProp('value', '');
    expect(screen.queryByRole('button', { name: 'Clear Exercise' })).toBeNull();
  });

  it('shows weight, grams, and disabled steppers', async () => {
    await renderKit();

    await fireEvent.press(screen.getByRole('button', { name: 'Increase Weight' }));
    expect(screen.getByTestId('kit-stepper-weight')).toHaveProp('value', '75');
    await fireEvent.press(screen.getByRole('button', { name: 'Decrease Grams' }));
    expect(screen.getByTestId('kit-stepper-grams')).toHaveProp('value', '90');
    expect(screen.getByTestId('kit-stepper-disabled')).toBeDisabled();
  });

  it('shows the meal chips and a disabled group', async () => {
    await renderKit();

    expect(screen.getByTestId('kit-chips-Dinner')).toBeChecked();
    await fireEvent.press(screen.getByTestId('kit-chips-Snacks'));
    expect(screen.getByTestId('kit-chips-Snacks')).toBeChecked();
    expect(screen.getByTestId('kit-chips-Dinner')).not.toBeChecked();
    expect(screen.getByTestId('kit-chips-disabled-Lunch')).toBeDisabled();
  });

  it('opens the targets sheet and closes it on a valid save, without an account', async () => {
    await renderKit();

    await fireEvent.press(screen.getByTestId('kit-targets-open'));
    expect(screen.getByTestId('briefing-targets-workout-input')).toHaveProp('value', '4');
    await fireEvent.press(screen.getByTestId('briefing-targets-save-button'));

    expect(screen.queryByTestId('briefing-targets-modal')).toBeNull();
  });

  it('opens the log food sheet and closes it on submit, without an account', async () => {
    await renderKit();

    await fireEvent.press(screen.getByTestId('kit-log-food-open'));
    expect(screen.getByTestId('log-food-name')).toHaveTextContent('Greek yogurt 0%');
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));

    expect(screen.queryByTestId('log-food-modal')).toBeNull();
  });

  it('opens the apply saved meal sheet and closes it on submit, without an account', async () => {
    await renderKit();

    await fireEvent.press(screen.getByTestId('kit-apply-saved-meal-open'));
    expect(screen.getByTestId('apply-meal-name')).toHaveTextContent('Morning oats bowl');
    await fireEvent.press(screen.getByTestId('apply-meal-confirm-button'));

    expect(screen.queryByTestId('apply-saved-meal-modal')).toBeNull();
  });

  it('opens the saved meal food picker and picks a sample food, without an account', async () => {
    await renderKit();

    await fireEvent.press(screen.getByTestId('kit-saved-meal-picker-open'));
    await fireEvent.press(
      await screen.findByTestId('saved-meal-picker-custom-item-kit-custom-oats'),
    );

    expect(screen.queryByTestId('saved-meal-food-picker-modal')).toBeNull();
  });

  it('previews food lookup states without network requests', async () => {
    await renderKit();

    expect(screen.getByTestId('lookup-custom-item-kit-custom-oats')).toBeOnTheScreen();
    expect(screen.getByTestId('lookup-off-item-4006381333931')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('kit-food-lookup-state-offError'));
    expect(screen.getByTestId('lookup-off-error')).toBeOnTheScreen();
    expect(screen.getByTestId('lookup-custom-item-kit-custom-oats')).toBeOnTheScreen();
  });

  it('offers the ten themes as touch targets, with the active one checked', async () => {
    await renderKit();

    const radios = screen.getAllByRole('radio', { name: THEME_RADIO });
    expect(radios).toHaveLength(10);
    for (const id of THEME_IDS) {
      expect(screen.getByTestId(`kit-theme-${id}`)).toHaveStyle({ minHeight: 44, minWidth: 44 });
    }
    expect(screen.getByRole('radio', { name: THEME_RADIO, checked: true })).toHaveProp(
      'accessibilityLabel',
      'Aphelion, light theme',
    );
  });

  it.each(THEME_IDS as (keyof typeof PALETTES)[])(
    'previews %s without saving it',
    async (id) => {
      const saved = readCachedAppearance();
      await renderKit();

      await fireEvent.press(screen.getByTestId(`kit-theme-${id}`));

      expect(screen.getByTestId(`kit-theme-${id}`)).toBeChecked();
      expect(screen.getAllByRole('radio', { name: THEME_RADIO, checked: true })).toHaveLength(1);
      expect(styleOf('kit-sky-zenith').backgroundColor).toBe(PALETTES[id].zenith);
      expect(styleOf('kit-star-protein').backgroundColor).toBe(
        SPECTRUM[PALETTES[id].scheme].protein,
      );
      expect(readCachedAppearance()).toEqual(saved);
    },
  );

  it.each([
    [959, 20, 80],
    [960, 48, 112],
    [961, 48, 112],
  ])('sizes margin and hero at width %i', async (width, margin, heroSize) => {
    setWindowWidth(width);
    await renderKit();

    expect(
      ReactNative.StyleSheet.flatten(
        screen.getByTestId('kit-scroll').props.contentContainerStyle,
      ).paddingHorizontal,
    ).toBe(margin);
    expect(styleOf('kit-type-hero').fontSize).toBe(heroSize);
  });
});

describe('Kit route', () => {
  const dev = globalThis as unknown as { __DEV__: boolean };
  const replace = jest.fn();

  beforeEach(() => {
    replace.mockClear();
    (useRouter as jest.Mock).mockReturnValue({ replace });
  });

  afterEach(() => {
    dev.__DEV__ = true;
  });

  it('renders the kit in development', async () => {
    await renderKit();

    expect(screen.getByTestId('kit-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('redirect')).toBeNull();
  });

  it('redirects to login in production', async () => {
    dev.__DEV__ = false;
    await renderKit();

    expect(screen.getByTestId('redirect')).toHaveTextContent('/(auth)/login');
    expect(screen.queryByTestId('kit-screen')).toBeNull();
  });

  it.each([
    [['(auth)', 'kit'], 0],
    [['(app)', 'home'], 1],
  ])('lets the root guard treat a signed-out user at %j', async (segments, redirects) => {
    (useSegments as jest.Mock).mockReturnValue(segments);
    await render(<RootLayout />);

    await waitFor(() => expect(screen.queryByTestId('bootstrap-loading')).toBeNull());
    expect(screen.queryByTestId('bootstrap-network-error-screen')).toBeNull();
    expect(replace).toHaveBeenCalledTimes(redirects);
  });
});
