import type { WorkoutTemplateSummaryResponse } from '@elumia/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';

import { TemplatesSection } from '../TemplatesSection';

jest.mock('expo-router', () => ({
  useRouter: jest.fn(),
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(effect, [effect]);
  },
}));

const TEMPLATE: WorkoutTemplateSummaryResponse = {
  id: 'push',
  name: 'Push day',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  last_used_at: null,
  set_count: 1,
  exercises: [
    {
      exercise_id: 'bench',
      exercise_slug: null,
      exercise_name: 'Bench press',
      modality: 'strength',
      muscle_group: 'chest',
      equipment: 'barbell',
      set_count: 1,
    },
  ],
};
const loadTemplates = async () => ({ data: [TEMPLATE] });

describe('TemplatesSection', () => {
  it('sums the sets of each muscle group, most sets first', async () => {
    const [exercise] = TEMPLATE.exercises;
    const template: WorkoutTemplateSummaryResponse = {
      ...TEMPLATE,
      exercises: [
        { ...exercise, exercise_id: 'curl', muscle_group: 'arms' },
        exercise,
        { ...exercise, exercise_id: 'fly' },
      ],
    };
    const load = async () => ({ data: [template] });
    await render(
      <ThemeProvider>
        <TemplatesSection loadTemplates={load} />
      </ThemeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('template-card-push')).toBeTruthy());

    expect(
      screen.getAllByTestId(/^template-push-muscle-/).map((node) => node.props.accessibilityLabel),
    ).toEqual(['Chest, 2 sets', 'Arms, 1 set']);
    expect(
      screen
        .getByTestId('template-push-muscle-chest')
        .queryAll((node) => typeof node.props.d === 'string'),
    ).not.toHaveLength(0);
  });

  it('shows no error on 401', async () => {
    const unauthorized = jest.fn(async () => ({ response: { status: 401 } }));
    await render(
      <ThemeProvider>
        <TemplatesSection loadTemplates={unauthorized} />
      </ThemeProvider>,
    );
    await waitFor(() => expect(unauthorized).toHaveBeenCalled());

    expect(screen.queryByTestId('templates-load-error')).toBeNull();
    expect(screen.getByTestId('templates-loading')).toBeTruthy();
  });

  it('names the card by what it lists, and starts it by its own button', async () => {
    const onNavigate = jest.fn();
    await render(
      <ThemeProvider>
        <TemplatesSection loadTemplates={loadTemplates} onNavigate={onNavigate} />
      </ThemeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('template-card-push')).toBeTruthy());

    expect(screen.getByTestId('template-open-push').props.accessibilityLabel).toBe(
      'Open Push day. 1 set · Never used. Bench press, 1 set',
    );
    expect(screen.getByTestId('template-start-push').props.accessibilityLabel).toBe(
      'Start Push day',
    );

    await fireEvent.press(screen.getByTestId('template-start-push'));
    expect(onNavigate).toHaveBeenLastCalledWith('/(app)/workouts/templates/push/start');
  });
});
