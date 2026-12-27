import type { BriefingDayResponse } from '@elumia/api-client';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { type DaysData, DaysSection } from '@/features/observatory/DaysSection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

jest.mock('expo-router', () => ({ router: {} }));

type Day = BriefingDayResponse;
type Workout = Day['workouts'][number];

const noRecovery = { hrv_ms: null, sleep_minutes: null, steps: null, steps_counted: true };
const empty = {
  alignment_score: null,
  training_score: null,
  nutrition_score: null,
  recovery_score: null,
  workouts: [],
  external_activities: [],
  nutrition: {
    entry_count: 0,
    consumed: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  },
  recovery: noRecovery,
};

function makeDay(date: string, overrides: Partial<Day> = {}): Day {
  return {
    date,
    status: 'completed',
    ...empty,
    alignment_score: 80,
    nutrition_score: 80,
    nutrition: {
      entry_count: 2,
      consumed: { calories_kcal: 1850, protein_g: 120, carbs_g: 0, fat_g: 0 },
    },
    recovery: { hrv_ms: 45.4, sleep_minutes: 432, steps: 8000, steps_counted: true },
    ...overrides,
  };
}

const workout = (overrides: Partial<Workout> = {}): Workout => ({
  id: 'w1',
  title: 'Push day',
  duration_seconds: 3480,
  modalities: ['strength'],
  pr_count: 1,
  ...overrides,
});

const MON = '2026-12-21';
const TUE = '2026-12-22';
const WED = '2026-12-23';
const FRI = '2026-12-25';
const SAT = '2026-12-26';
const SUN = '2026-12-27';

/** Friday 25 December is today. */
const week = (today: Partial<Day> = {}): Day[] => [
  makeDay(MON, { workouts: [workout()] }),
  makeDay(TUE),
  makeDay(WED, {
    workouts: [
      workout({ id: 'w2', title: 'Run', duration_seconds: 1880, pr_count: 0 }),
      workout({ id: 'w3', title: 'Row', duration_seconds: null, pr_count: 2 }),
    ],
    external_activities: [
      { record_id: 'x1', activity_type: 'walking', duration_seconds: 1440 },
      { record_id: 'x2', activity_type: 'yoga', duration_seconds: null },
    ],
  }),
  makeDay('2026-12-24', { ...empty }),
  makeDay(FRI, {
    status: 'in_progress',
    nutrition_score: null,
    recovery: { hrv_ms: 53, sleep_minutes: 400, steps: 2310, steps_counted: false },
    workouts: [workout({ id: 'w4', title: 'Leg day', duration_seconds: 3840 })],
    ...today,
  }),
  makeDay(SAT, { status: 'future', ...empty }),
  makeDay(SUN, { status: 'future', ...empty }),
];

const pastWeek = [makeDay('2026-12-14'), makeDay('2026-12-20', { alignment_score: 55 })];

const callbacks = {
  onOpenWorkout: jest.fn(),
  onOpenExternalActivity: jest.fn(),
  onOpenHistory: jest.fn(),
  onOpenDiary: jest.fn(),
};

const section = (days: Day[], targets_configured = true) => {
  const data: DaysData = { days, nutrition: { targets_configured } };
  return (
    <ThemeProvider>
      <DaysSection data={data} {...callbacks} />
    </ThemeProvider>
  );
};

const show = (days: Day[] = week(), targets = true) => render(section(days, targets));
const press = (id: string) => fireEvent.press(screen.getByTestId(`weekly-briefing-${id}`));
const select = (date: string) => press(`moon-${date}`);
const expectText = (id: string, expected: string) =>
  expect(screen.getByTestId(`weekly-briefing-day-${id}`)).toHaveTextContent(expected, {
    exact: true,
  });
const absent = (id: string) => expect(screen.queryByTestId(`weekly-briefing-${id}`)).toBeNull();
const shownDay = (date: string) =>
  expect(screen.getByTestId(`weekly-briefing-day-${date}`)).toBeOnTheScreen();
/** The names of the links, without the seven moons. */
const links = () =>
  screen
    .getAllByRole('button')
    .filter((button) => !button.props.testID.startsWith('weekly-briefing-moon-'))
    .map((button) => button.props.accessibilityLabel);

describe('DaysSection', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows seven moons and selects today', async () => {
    await show();

    expect(screen.getByRole('header')).toHaveTextContent('Days', { exact: true });
    expect(screen.getAllByTestId(/^weekly-briefing-moon-/)).toHaveLength(7);
    shownDay(FRI);
    expect(screen.getByText('Friday 25 December, today')).toBeOnTheScreen();
    expectText(`${FRI}-score`, '80');
    expectText(`${FRI}-recovery`, '6h 40m sleep, HRV 53 ms, 2,310 steps (not counted yet)');
    expect(links()).toEqual([
      'Open workout Leg day, 1:04:00, 1 record, Friday 25 December',
      'Open nutrition diary, 1850 kcal, 120g protein, Friday 25 December',
    ]);
    expect(screen.getByText('Meals not counted yet')).toBeOnTheScreen();
  });

  it('shows a training day with its recovery', async () => {
    await show();
    await select(MON);

    expect(screen.getByText('Monday 21 December')).toBeOnTheScreen();
    expectText(`${MON}-recovery`, '7h 12m sleep, HRV 45 ms, 8,000 steps');
    expect(screen.getByText('Push day, 58:00, 1 record')).toBeOnTheScreen();
    expect(screen.queryByText(/today|Rest day|not counted/)).toBeNull();
    absent(`day-${MON}-history`);
  });

  it('names a rest day and links it to the history', async () => {
    await show();
    await select(TUE);

    expectText(`${TUE}-recovery`, 'Rest day. 7h 12m sleep, HRV 45 ms, 8,000 steps');
    expect(links()).toEqual([
      'Open workout history, Tuesday 22 December',
      'Open nutrition diary, 1850 kcal, 120g protein, Tuesday 22 December',
    ]);
    await press(`day-${TUE}-history`);
    expect(callbacks.onOpenHistory).toHaveBeenCalledTimes(1);
  });

  it('lists several workouts and External Activities, leaving out what is unknown', async () => {
    await show();
    await select(WED);

    expect(links()).toEqual([
      'Open workout Run, 31:20, Wednesday 23 December',
      'Open workout Row, 2 records, Wednesday 23 December',
      'Open Samsung Health, Walking, 24:00, Wednesday 23 December',
      'Open Samsung Health, Yoga, Wednesday 23 December',
      'Open nutrition diary, 1850 kcal, 120g protein, Wednesday 23 December',
    ]);
  });

  it('opens each link of the selected day', async () => {
    await show();
    await select(WED);

    await press('workout-w3');
    expect(callbacks.onOpenWorkout).toHaveBeenLastCalledWith('w3');
    await press('external-x1');
    expect(callbacks.onOpenExternalActivity).toHaveBeenLastCalledWith('x1');
    await press(`day-${WED}-diary`);
    expect(callbacks.onOpenDiary).toHaveBeenLastCalledWith(WED);

    await select(MON);
    await press(`day-${MON}-diary`);
    expect(callbacks.onOpenDiary).toHaveBeenLastCalledWith(MON);
  });

  it.each([
    [0, 'Push day, 58:00'],
    [1, 'Push day, 58:00, 1 record'],
    [2, 'Push day, 58:00, 2 records'],
  ])('shows %i records', async (pr_count, label) => {
    await show(week({ workouts: [workout({ pr_count })] }));

    expect(screen.getByText(label)).toBeOnTheScreen();
  });

  it('keeps a duration of zero', async () => {
    await show(week({ workouts: [workout({ duration_seconds: 0, pr_count: 0 })] }));

    expect(screen.getByText('Push day, 00:00')).toBeOnTheScreen();
  });

  it.each([
    ['sleep_minutes', 'HRV 53 ms, 2,310 steps'],
    ['hrv_ms', '6h 40m sleep, 2,310 steps'],
    ['steps', '6h 40m sleep, HRV 53 ms'],
  ])('leaves out a missing %s', async (field, expected) => {
    const recovery = { hrv_ms: 53, sleep_minutes: 400, steps: 2310, steps_counted: true };
    await show(week({ recovery: { ...recovery, [field]: null } }));

    expectText(`${FRI}-recovery`, expected);
  });

  it.each([
    ['sleep_minutes', '0h 00m sleep'],
    ['hrv_ms', 'HRV 0 ms'],
    ['steps', '0 steps'],
  ])('keeps a %s of zero', async (field, expected) => {
    await show(week({ recovery: { ...noRecovery, [field]: 0 } }));

    expectText(`${FRI}-recovery`, expected);
  });

  it.each([
    [0, '0'],
    [100, '100'],
    [null, 'No score'],
  ])('shows a score of %s', async (alignment_score, expected) => {
    await show(week({ alignment_score }));

    expectText(`${FRI}-score`, expected);
  });

  it.each<[string, boolean, number | null, boolean]>([
    ['no score and targets', true, null, true],
    ['a score of 0', true, 0, false],
    ['no targets', false, null, false],
  ])('with %s, says that meals are not counted: %s', async (_, targets, nutrition_score, shown) => {
    await show(week({ nutrition_score }), targets);

    expect(screen.queryByText('Meals not counted yet') !== null).toBe(shown);
  });

  it('does not mark the meals of a past day as uncounted', async () => {
    const days = week();
    days[0] = makeDay(MON, { nutrition_score: null });
    await show(days);
    await select(MON);

    expect(screen.queryByText('Meals not counted yet')).toBeNull();
  });

  it('shows a day without any data', async () => {
    await show();
    await select('2026-12-24');

    expectText('2026-12-24-score', 'No score');
    expectText('2026-12-24-recovery', 'Rest day.');
    expect(links()).toEqual([
      'Open workout history, Thursday 24 December',
      'Open nutrition diary, 0 kcal, 0g protein, Thursday 24 December',
    ]);
  });

  it('says that a future day is not here yet, without links', async () => {
    await show();
    await select(SAT);

    expect(screen.getByText('Saturday 26 December')).toBeOnTheScreen();
    expectText(`${SAT}-score`, 'Not here yet');
    absent(`day-${SAT}-recovery`);
    expect(links()).toEqual([]);
    expect(screen.queryByText(/Rest day|not counted/)).toBeNull();
  });

  it('selects the last day of a past week', async () => {
    await show(pastWeek);

    shownDay('2026-12-20');
    expectText('2026-12-20-score', '55');
  });

  it('keeps the chosen day when the same week reloads', async () => {
    const { rerender } = await show();
    await select(MON);

    await rerender(section(week({ alignment_score: 90 })));

    shownDay(MON);
    absent(`day-${FRI}`);
  });

  it('goes back to the default day in another week', async () => {
    const { rerender } = await show();
    await select(MON);

    await rerender(section(pastWeek));

    shownDay('2026-12-20');
  });
});
