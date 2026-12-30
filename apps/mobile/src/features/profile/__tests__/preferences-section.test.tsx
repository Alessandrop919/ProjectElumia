import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  PreferencesSection,
  type PreferencesSectionProps,
} from '@/features/profile/PreferencesSection';
import { ICON_PATHS } from '@/ui/primitives/Icon';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function renderSection(props: Partial<PreferencesSectionProps> = {}) {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <PreferencesSection
        displayName="Ada Lovelace"
        setDisplayName={jest.fn()}
        locale="en-IT"
        setLocale={jest.fn()}
        timezone="Europe/Rome"
        setTimezone={jest.fn()}
        unitSystem="metric"
        setUnitSystem={jest.fn()}
        workoutTarget="4"
        setWorkoutTarget={jest.fn()}
        stepTarget="10000"
        setStepTarget={jest.fn()}
        fieldErrors={{}}
        {...props}
      />
    </SafeAreaProvider>,
  );
}

describe('PreferencesSection', () => {
  it('shows every preference, keeping a saved value outside the lists', async () => {
    await renderSection();

    expect(screen.getByTestId('profile-display-name-input')).toHaveProp('value', 'Ada Lovelace');
    expect(screen.getByTestId('profile-locale-input-label')).toHaveTextContent('en-IT');
    expect(screen.getByTestId('profile-timezone-input-code')).toHaveTextContent('Europe/Rome');
    expect(screen.getByTestId('profile-unit-metric')).toBeChecked();
    expect(screen.getByTestId('profile-workout-target-input')).toHaveProp('value', '4');
    expect(screen.getByTestId('profile-step-target-input')).toHaveProp('value', '10000');
  });

  it('draws a decorative icon beside the group heading', async () => {
    await renderSection();

    const heading = screen.getByRole('header', { name: 'You' }).parent!;
    expect(heading.queryAll((node) => node.props.d === ICON_PATHS.me)).toHaveLength(1);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('reports edits', async () => {
    const setUnitSystem = jest.fn();
    const setStepTarget = jest.fn();
    await renderSection({ setUnitSystem, setStepTarget });

    await fireEvent.press(screen.getByTestId('profile-unit-imperial'));
    await fireEvent.changeText(screen.getByTestId('profile-step-target-input'), '9000');

    expect(setUnitSystem).toHaveBeenCalledWith('imperial');
    expect(setStepTarget).toHaveBeenCalledWith('9000');
  });

  it('puts each server error on its field', async () => {
    await renderSection({
      fieldErrors: {
        display_name: 'Bad name',
        locale: 'Bad locale',
        timezone: 'Bad timezone',
        unit_system: 'Bad unit',
        weekly_workout_target: 'Bad workouts',
        daily_step_target: 'Bad steps',
      },
    });

    for (const [testID, message] of [
      ['profile-display-name-input', 'Bad name'],
      ['profile-locale-input', 'Bad locale'],
      ['profile-timezone-input', 'Bad timezone'],
      ['profile-workout-target-input', 'Bad workouts'],
      ['profile-step-target-input', 'Bad steps'],
    ]) {
      expect(screen.getByTestId(`${testID}-error`)).toHaveTextContent(message);
    }
    expect(screen.getByText('Bad unit')).toBeTruthy();
  });

  it('cannot be edited while disabled', async () => {
    await renderSection({ disabled: true });

    expect(screen.getByTestId('profile-display-name-input')).toHaveProp('editable', false);
    expect(screen.getByTestId('profile-locale-input')).toBeDisabled();
    expect(screen.getByTestId('profile-unit-imperial')).toBeDisabled();
    expect(screen.getByTestId('profile-step-target-input')).toHaveProp('editable', false);
  });
});
