import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { upsertMyProfile } from '@/lib/api';

import { BriefingTargetsSheet } from '../BriefingTargetsSheet';

jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/api', () => ({ apiClient: {}, upsertMyProfile: jest.fn() }));

const upsert = upsertMyProfile as jest.Mock;
const onClose = jest.fn();
const onSaved = jest.fn();
const setMeProfile = jest.fn();
const WORKOUT_ERROR = 'Enter a whole number from 1 to 14.';
const STEP_ERROR = 'Enter a whole number from 1000 to 50000.';
const SAVE_ERROR = 'Unable to save your targets. Check your connection and try again.';

function signIn(weekly_workout_target = 5, daily_step_target = 9000) {
  (useAuth as jest.Mock).mockReturnValue({
    me: { profile: { display_name: 'Ada', weekly_workout_target, daily_step_target } },
    setMeProfile,
  });
}

const sheet = (visible = true) => (
  <ThemeProvider>
    <BriefingTargetsSheet visible={visible} onClose={onClose} onSaved={onSaved} />
  </ThemeProvider>
);

const workoutInput = () => screen.getByTestId('briefing-targets-workout-input');
const stepInput = () => screen.getByTestId('briefing-targets-step-input');
const save = () => fireEvent.press(screen.getByTestId('briefing-targets-save-button'));
const cancel = () => fireEvent.press(screen.getByTestId('briefing-targets-cancel-button'));
const requestClose = () =>
  fireEvent(screen.getByTestId('briefing-targets-modal'), 'requestClose');

async function fill(workouts: string, steps: string) {
  await fireEvent.changeText(workoutInput(), workouts);
  await fireEvent.changeText(stepInput(), steps);
}

const failure = (status: number, message: string, details: unknown = null) => ({
  error: { error: { code: 'failed', message, details } },
  response: { status },
});

describe('BriefingTargetsSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    signIn();
    upsert.mockResolvedValue({ data: { onboarding_state: 'completed' } });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('starts from the saved targets, with their hints', async () => {
    await render(sheet());

    expect(workoutInput()).toHaveProp('value', '5');
    expect(stepInput()).toHaveProp('value', '9000');
    expect(screen.getByText('Workouts per week, 1 to 14.')).toBeOnTheScreen();
    expect(screen.getByText('Steps per day, 1000 to 50000.')).toBeOnTheScreen();
  });

  it('starts over at each opening, from the targets saved by then', async () => {
    const { rerender } = await render(sheet());
    await fill('0', '12345');
    await save();

    await rerender(sheet(false));
    signIn(6, 7000);
    await rerender(sheet());

    expect(workoutInput()).toHaveProp('value', '6');
    expect(stepInput()).toHaveProp('value', '7000');
    expect(screen.queryByTestId('briefing-targets-workout-input-error')).toBeNull();
  });

  it.each([
    ['1', '9000'],
    ['14', '9000'],
    ['5', '1000'],
    ['5', '50000'],
  ])('saves the bound %s workouts, %s steps', async (workouts, steps) => {
    await render(sheet());
    await fill(workouts, steps);
    await save();

    expect(upsert).toHaveBeenCalledWith({
      client: {},
      body: {
        display_name: 'Ada',
        weekly_workout_target: Number(workouts),
        daily_step_target: Number(steps),
      },
    });
    expect(setMeProfile).toHaveBeenCalledWith({ onboarding_state: 'completed' });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ['workout', '0', '9000'],
    ['workout', '15', '9000'],
    ['workout', '', '9000'],
    ['workout', '3.5', '9000'],
    ['step', '5', '999'],
    ['step', '5', '50001'],
    ['step', '5', ''],
    ['step', '5', '8000.5'],
  ])('marks only the %s field for "%s" and "%s"', async (field, workouts, steps) => {
    await render(sheet());
    await fill(workouts, steps);
    await save();

    const other = field === 'workout' ? 'step' : 'workout';
    expect(screen.getByTestId(`briefing-targets-${field}-input-error`)).toHaveTextContent(
      field === 'workout' ? WORKOUT_ERROR : STEP_ERROR,
    );
    expect(screen.queryByTestId(`briefing-targets-${other}-input-error`)).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('shows the message of a failed save, keeps the input, and can then be closed', async () => {
    const announce = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility');
    upsert.mockResolvedValue(failure(503, 'Profile offline.'));
    await render(sheet());
    await fill('3', '12000');
    await save();

    expect(screen.getByRole('alert')).toHaveTextContent('Profile offline.');
    expect(announce).toHaveBeenCalledWith('Profile offline.');
    expect(workoutInput()).toHaveProp('value', '3');
    expect(stepInput()).toHaveProp('value', '12000');
    expect(onSaved).not.toHaveBeenCalled();
    expect(setMeProfile).not.toHaveBeenCalled();

    await requestClose();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the message of a request that throws', async () => {
    upsert.mockRejectedValue(new Error('Network request failed'));
    await render(sheet());
    await save();

    expect(screen.getByTestId('briefing-targets-error')).toHaveTextContent(
      'Network request failed',
    );
  });

  it.each([
    ['workout', 'weekly_workout_target'],
    ['step', 'daily_step_target'],
  ])('marks the %s field that the server rejects', async (field, key) => {
    upsert.mockResolvedValue(
      failure(422, 'Validation failed.', [{ loc: ['body', key], msg: 'Rejected.' }]),
    );
    await render(sheet());
    await save();

    const other = field === 'workout' ? 'step' : 'workout';
    expect(screen.getByTestId(`briefing-targets-${field}-input-error`)).toHaveTextContent(
      'Rejected.',
    );
    expect(screen.queryByTestId(`briefing-targets-${other}-input-error`)).toBeNull();
    expect(screen.getByTestId('briefing-targets-error')).toHaveTextContent('Validation failed.');
  });

  it('shows no message on a 401, which signs the user out', async () => {
    upsert.mockResolvedValue(failure(401, 'Expired.'));
    await render(sheet());
    await save();

    expect(screen.queryByTestId('briefing-targets-error')).toBeNull();
    expect(screen.queryByText(SAVE_ERROR)).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('cancels without saving', async () => {
    await render(sheet());
    await fill('3', '12000');
    await cancel();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('saves once on a double press and cannot be closed while saving', async () => {
    let finish: (result: unknown) => void = () => {};
    upsert.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await render(sheet());

    await save();
    await save();

    expect(upsert).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('briefing-targets-save-button')).toBeBusy();
    expect(screen.getByTestId('briefing-targets-cancel-button')).toBeDisabled();
    expect(workoutInput()).toBeDisabled();
    expect(stepInput()).toBeDisabled();
    await cancel();
    await requestClose();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => finish(failure(503, 'Profile offline.')));

    expect(screen.getByTestId('briefing-targets-cancel-button')).toBeEnabled();
    await cancel();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
