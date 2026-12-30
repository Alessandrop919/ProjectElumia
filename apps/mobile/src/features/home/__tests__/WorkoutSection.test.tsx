import type {
  BriefingDayWorkoutResponse,
  LastSessionSummary,
  WorkoutTemplateSummaryResponse,
} from '@elumia/api-client';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { WorkoutSection, type WorkoutSectionProps } from '@/features/home/WorkoutSection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { ICON_PATHS } from '@/ui/primitives/Icon';

jest.mock('expo-router', () => ({ router: {} }));

const exercise = (exercise_name: string, set_count: number) => ({
  equipment: 'barbell' as const,
  exercise_id: exercise_name,
  exercise_name,
  exercise_slug: null,
  modality: 'strength' as const,
  muscle_group: 'chest' as const,
  set_count,
});

const template = (
  extra: Partial<WorkoutTemplateSummaryResponse> = {},
): WorkoutTemplateSummaryResponse => ({
  id: 'push',
  name: 'Push day',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  last_used_at: '2026-12-22T18:00:00Z',
  set_count: 5,
  exercises: [exercise('Bench press', 3), exercise('Cable fly', 2)],
  ...extra,
});

const session = (extra: Partial<LastSessionSummary> = {}): LastSessionSummary => ({
  id: 's1',
  title: 'Pull day',
  performed_at: '2026-12-25T08:00:00Z',
  duration_seconds: null,
  exercise_count: 2,
  modalities: ['strength'],
  set_count: 12,
  total_volume_kg: 4200,
  total_distance_km: 0,
  pr_count: 2,
  ...extra,
});

const retry = jest.fn();
const onStart = jest.fn();
const onOpenSession = jest.fn();
const onLogWorkout = jest.fn();

const show = (props: Partial<WorkoutSectionProps> = {}) =>
  render(
    <ThemeProvider>
      <WorkoutSection
        templates={[template()]}
        summary={{ last_session: null }}
        loading={false}
        error={null}
        retry={retry}
        now={new Date('2026-12-25T12:00:00Z')}
        timeZone="Europe/Rome"
        unitSystem="metric"
        onStart={onStart}
        onOpenSession={onOpenSession}
        onLogWorkout={onLogWorkout}
        {...props}
      />
    </ThemeProvider>,
  );

const header = () => screen.getByRole('header');

// Nodes that draw this icon's path inside the element.
const drawn = (id: string, name: keyof typeof ICON_PATHS) =>
  screen.getByTestId(id).queryAll((node) => node.props.d === ICON_PATHS[name]);

describe('WorkoutSection', () => {
  beforeEach(() => jest.clearAllMocks());

  it('proposes the next template with its exercises, sets, and last use', async () => {
    await show();

    expect(header()).toHaveTextContent('Next in your rotation');
    expect(screen.getByText('Push day')).toBeOnTheScreen();
    expect(screen.getByText('Bench press, Cable fly')).toBeOnTheScreen();
    expect(screen.getByTestId('home-workout-meta')).toHaveTextContent(
      '5 sets · Last done 3 days ago',
    );
    expect(screen.getByTestId('home-workout-stars')).toHaveProp('aria-label', '0 of 5 sets done');
    await fireEvent.press(screen.getByTestId('home-workout-start-button'));
    expect(onStart).toHaveBeenCalledWith('push');
  });

  it('says a template was never used', async () => {
    await show({ templates: [template({ last_used_at: null, set_count: 1 })] });

    expect(screen.getByTestId('home-workout-meta')).toHaveTextContent('1 set · Never used');
  });

  // Rome is UTC+1 in December: midnight of the 25th is 23:00 UTC of the 24th.
  it.each([
    ['2026-12-24T22:59:59.999Z', 'Next in your rotation'],
    ['2026-12-24T23:00:00Z', 'Done today'],
    ['2026-12-25T22:59:59.999Z', 'Done today'],
    ['2026-12-25T23:00:00Z', 'Next in your rotation'],
  ])('reads a session at %s as "%s"', async (performed_at, title) => {
    await show({ summary: { last_session: session({ performed_at }) } });

    expect(header()).toHaveTextContent(title);
  });

  it('shows the session done today and opens it', async () => {
    await show({ summary: { last_session: session() } });

    expect(screen.getByText('Pull day')).toBeOnTheScreen();
    expect(screen.getByTestId('home-workout-totals')).toHaveTextContent(
      '12 sets · 4,200 kg · 2 records',
    );
    expect(screen.queryByTestId('home-workout-start-button')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Open session Pull day' }));
    expect(onOpenSession).toHaveBeenCalledWith('s1');
  });

  it.each([
    [{ pr_count: 1 }, 'metric', '12 sets · 4,200 kg · 1 record', 'volume'],
    [{ pr_count: 0 }, 'metric', '12 sets · 4,200 kg', 'volume'],
    [{}, 'imperial', '12 sets · 9,259 lb · 2 records', 'volume'],
    [
      { total_volume_kg: 0, total_distance_km: 5 },
      'metric',
      '12 sets · 5.00 km · 2 records',
      'distance',
    ],
    [
      { total_volume_kg: 0, total_distance_km: 5 },
      'imperial',
      '12 sets · 3.11 mi · 2 records',
      'distance',
    ],
    [{ total_volume_kg: 0, pr_count: 0, set_count: 1 }, 'metric', '1 set', null],
    // Just above zero: any volume wins over distance, and any distance shows without volume.
    [{ total_volume_kg: 1, total_distance_km: 5 }, 'metric', '12 sets · 1 kg · 2 records', 'volume'],
    [
      { total_volume_kg: 0, total_distance_km: 0.01 },
      'metric',
      '12 sets · 0.01 km · 2 records',
      'distance',
    ],
  ] as const)('writes the totals of %j in %s units', async (extra, unitSystem, text, icon) => {
    await show({ summary: { last_session: session(extra) }, unitSystem });

    expect(screen.getByTestId('home-workout-totals')).toHaveTextContent(text, { exact: true });
    for (const name of ['volume', 'distance'] as const) {
      expect(drawn('home-workout-totals', name)).toHaveLength(name === icon ? 1 : 0);
    }
  });

  it('offers to log a workout without a template', async () => {
    await show({ templates: [] });

    expect(header()).toHaveTextContent('Workout');
    await fireEvent.press(screen.getByRole('button', { name: 'Log workout' }));
    expect(onLogWorkout).toHaveBeenCalled();
    expect(screen.getByTestId('home-log-workout-button')).toBeOnTheScreen();
  });

  it.each([
    ['both are loading', { templates: null, summary: null }],
    ['the templates are loading', { templates: null }],
    ['the summary is loading', { summary: null }],
  ])('shows a skeleton while %s', async (_name, props) => {
    await show({ ...props, loading: true });

    expect(screen.getByTestId('home-workout-loading')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the session done today while the templates are missing', async () => {
    await show({ templates: null, loading: true, summary: { last_session: session() } });

    expect(header()).toHaveTextContent('Done today');
    expect(screen.queryByTestId('home-workout-loading')).toBeNull();
  });

  it('proposes the template when the summary failed', async () => {
    await show({ summary: null });

    expect(screen.getByTestId('home-workout-start-button')).toBeOnTheScreen();
  });

  it('shows the error with retry and no action without data', async () => {
    await show({ templates: null, summary: null, error: 'No connection.' });

    expect(screen.getByTestId('home-workout-error')).toHaveTextContent(/No connection\./);
    expect(screen.queryByTestId('home-log-workout-button')).toBeNull();
    expect(screen.queryByTestId('home-workout-loading')).toBeNull();
    await fireEvent.press(screen.getByRole('button'));
    expect(retry).toHaveBeenCalled();
  });

  it('keeps the data under an error', async () => {
    await show({ error: 'No connection.' });

    expect(screen.getByTestId('home-workout-error')).toBeOnTheScreen();
    expect(screen.getByTestId('home-workout-start-button')).toBeOnTheScreen();
  });

  describe('past day', () => {
    const dayWorkout = (
      extra: Partial<BriefingDayWorkoutResponse> = {},
    ): BriefingDayWorkoutResponse => ({
      id: 'w1',
      title: 'Push day',
      duration_seconds: 3600,
      modalities: ['strength'],
      pr_count: 1,
      ...extra,
    });

    it('says there were no workouts when the past day has zero workouts', async () => {
      await show({ isPastDay: true, templates: null, summary: null, dayWorkouts: [] });

      expect(header()).toHaveTextContent('Workouts');
      expect(screen.getByTestId('home-workout-empty')).toHaveTextContent('No workouts on this day');
      // The figure is decorative: screen readers only hear the sentence.
      expect(screen.queryByTestId('home-workout-empty-figure')).toBeNull();
      expect(
        screen
          .getByTestId('home-workout-empty-figure', { includeHiddenElements: true })
          .queryAll((node) => typeof node.props.d === 'string'),
      ).not.toHaveLength(0);
      expect(screen.queryByTestId('home-workout-start-button')).toBeNull();
      expect(screen.queryByTestId('home-log-workout-button')).toBeNull();
      expect(screen.queryByTestId('home-workout-open-button')).toBeNull();
    });

    it('shows one workout on a past day and opens its session detail', async () => {
      await show({
        isPastDay: true,
        templates: null,
        summary: null,
        dayWorkouts: [dayWorkout({ id: 'w-only', title: 'Upper body', duration_seconds: 2700, pr_count: 0 })],
      });

      expect(header()).toHaveTextContent('Workouts');
      expect(screen.getByText('Upper body')).toBeOnTheScreen();
      expect(screen.getByText('45:00')).toBeOnTheScreen();
      expect(drawn('home-workout-session-w-only', 'duration')).toHaveLength(1);
      await fireEvent.press(
        screen.getByRole('button', { name: 'Open session Upper body, 45:00' }),
      );
      expect(onOpenSession).toHaveBeenCalledWith('w-only');
    });

    it('shows two workouts on a past day with links to each session detail', async () => {
      await show({
        isPastDay: true,
        templates: null,
        summary: null,
        dayWorkouts: [
          dayWorkout({ id: 'w1', title: 'Push day', duration_seconds: 3600, pr_count: 2 }),
          dayWorkout({ id: 'w2', title: 'Evening run', duration_seconds: null, pr_count: 0 }),
        ],
      });

      expect(screen.getByText('Push day')).toBeOnTheScreen();
      expect(screen.getByText('1:00:00 · 2 records')).toBeOnTheScreen();
      expect(drawn('home-workout-session-w1', 'duration')).toHaveLength(1);
      // No duration, so no duration icon.
      expect(drawn('home-workout-session-w2', 'duration')).toHaveLength(0);
      expect(
        screen.getByRole('button', { name: 'Open session Push day, 1:00:00, 2 records' }),
      ).toBeOnTheScreen();
      expect(screen.getByText('Evening run')).toBeOnTheScreen();

      await fireEvent.press(screen.getByTestId('home-workout-session-w1'));
      await fireEvent.press(screen.getByRole('button', { name: 'Open session Evening run' }));

      expect(onOpenSession).toHaveBeenNthCalledWith(1, 'w1');
      expect(onOpenSession).toHaveBeenNthCalledWith(2, 'w2');
    });

    it('shows loading skeleton while past-day briefing loads, and keeps workouts under an error', async () => {
      await show({ isPastDay: true, templates: null, summary: null, dayWorkouts: null, loading: true });
      expect(screen.getByTestId('home-workout-loading')).toBeOnTheScreen();
      expect(screen.queryByTestId('home-workout-empty')).toBeNull();

      await screen.rerender(
        <ThemeProvider>
          <WorkoutSection
            templates={null}
            summary={null}
            loading={false}
            error="No connection."
            retry={retry}
            now={new Date('2026-12-25T12:00:00Z')}
            timeZone="Europe/Rome"
            unitSystem="metric"
            isPastDay
            dayWorkouts={[dayWorkout()]}
            onStart={onStart}
            onOpenSession={onOpenSession}
            onLogWorkout={onLogWorkout}
          />
        </ThemeProvider>,
      );
      expect(screen.getByTestId('home-workout-error')).toBeOnTheScreen();
      expect(screen.getByTestId('home-workout-session-w1')).toBeOnTheScreen();
    });
  });
});
