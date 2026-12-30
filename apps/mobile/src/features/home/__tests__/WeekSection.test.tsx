import type { LastSessionSummary } from '@elumia/api-client';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import {
  type WeekBriefing,
  type WeekDay,
  WeekSection,
  type WeekSectionProps,
  type WeekSummary,
} from '@/features/home/WeekSection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { ICON_PATHS } from '@/ui/primitives/Icon';

jest.mock('expo-router', () => ({ router: {} }));

const day = (date: string, extra: Partial<WeekDay> = {}): WeekDay => ({
  date,
  status: 'completed',
  alignment_score: 78,
  workouts: [{ title: 'Legs' }],
  nutrition: { entry_count: 3, consumed: { calories_kcal: 2190.4 } },
  recovery: { sleep_minutes: 440 },
  ...extra,
});

const nothing = {
  alignment_score: null,
  workouts: [],
  nutrition: { entry_count: 0, consumed: { calories_kcal: 0 } },
  recovery: { sleep_minutes: null },
};

// Monday 21 to Sunday 27 December 2026; today is Friday.
const DAYS: WeekDay[] = [
  day('2026-12-21'),
  day('2026-12-22', { recovery: { sleep_minutes: 485 } }),
  day('2026-12-23', nothing),
  day('2026-12-24', { alignment_score: null }),
  day('2026-12-25', { status: 'in_progress', alignment_score: 64 }),
  day('2026-12-26', { ...nothing, status: 'future' }),
  day('2026-12-27', { ...nothing, status: 'future' }),
];

const briefingData = (extra: Partial<WeekBriefing> = {}): WeekBriefing => ({
  alignment_score: 81,
  delta_vs_previous_week: 6,
  days: DAYS,
  ...extra,
});

const session = (extra: Partial<LastSessionSummary> = {}): LastSessionSummary => ({
  id: 's1',
  title: 'Pull day',
  performed_at: '2026-12-24T08:00:00Z',
  duration_seconds: null,
  exercise_count: 2,
  modalities: ['strength'],
  set_count: 12,
  total_volume_kg: 4200,
  total_distance_km: 0,
  pr_count: 0,
  ...extra,
});

const summaryData = (extra: Partial<WeekSummary> = {}): WeekSummary => ({
  sessions_count: 3,
  total_volume_kg: 1000,
  total_distance_km: 5,
  weekly_streak_weeks: 6,
  pr_count_this_week: 2,
  last_session: session(),
  ...extra,
});

const retryBriefing = jest.fn();
const retrySummary = jest.fn();
const onOpenBriefing = jest.fn();
const onOpenSession = jest.fn();

const briefing = (extra: Partial<WeekSectionProps['briefing']> = {}) => ({
  data: briefingData(),
  loading: false,
  error: null,
  retry: retryBriefing,
  ...extra,
});

const summary = (extra: Partial<WeekSectionProps['summary']> = {}) => ({
  data: summaryData(),
  loading: false,
  error: null,
  retry: retrySummary,
  ...extra,
});

const section = (props: Partial<WeekSectionProps> = {}) => (
  <ThemeProvider>
    <WeekSection
      briefing={briefing()}
      summary={summary()}
      unitSystem="metric"
      onOpenBriefing={onOpenBriefing}
      onOpenSession={onOpenSession}
      {...props}
    />
  </ThemeProvider>
);

const show = (props: Partial<WeekSectionProps> = {}) => render(section(props));

const note = () => screen.getByTestId('home-week-day-note');
const moon = (date: string) => screen.getByTestId(`home-week-day-${date}`);
const text = (testID: string) => screen.getByTestId(testID);

// Nodes that draw this icon's path inside the element.
const drawn = (id: string, name: keyof typeof ICON_PATHS) =>
  screen.getByTestId(id).queryAll((node) => node.props.d === ICON_PATHS[name]);

describe('WeekSection', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the heading, the score, the change, and seven moons on today', async () => {
    await show();

    expect(screen.getByRole('header')).toHaveTextContent('This week');
    expect(text('home-week-score')).toHaveTextContent('81 alignment, up 6');
    expect(screen.getAllByTestId(/^home-week-day-2026/)).toHaveLength(7);
    expect(note()).toHaveTextContent('Today 64. Legs, 2,190 kcal so far, 7h 20m sleep');
    expect(moon('2026-12-25')).toBeSelected();
    expect(moon('2026-12-21')).not.toBeSelected();
  });

  it.each([
    [1, '81 alignment, up 1'],
    [0, '81 alignment, no change'],
    [-1, '81 alignment, down 1'],
    [null, '81 alignment'],
  ])('writes a change of %s as "%s"', async (delta_vs_previous_week, expected) => {
    await show({ briefing: briefing({ data: briefingData({ delta_vs_previous_week }) }) });

    expect(text('home-week-score')).toHaveTextContent(expected, { exact: true });
  });

  it('leaves out a score that is missing and says how to start it', async () => {
    await show({ briefing: briefing({ data: briefingData({ alignment_score: null }) }) });

    expect(screen.queryByTestId('home-week-score')).toBeNull();
    expect(text('home-alignment-empty')).toBeOnTheScreen();
  });

  it('shows a score of zero', async () => {
    await show({ briefing: briefing({ data: briefingData({ alignment_score: 0 }) }) });

    expect(text('home-week-score')).toHaveTextContent('0 alignment, up 6');
    expect(screen.queryByTestId('home-alignment-empty')).toBeNull();
  });

  it.each([
    ['2026-12-21', 'Monday, score 78 out of 100', 'Monday 78. Legs, 2,190 kcal, 7h 20m sleep'],
    ['2026-12-22', 'Tuesday, score 78 out of 100', 'Tuesday 78. Legs, 2,190 kcal, 8h 05m sleep'],
    ['2026-12-23', 'Wednesday, no score', 'Wednesday No score'],
    ['2026-12-24', 'Thursday, no score', 'Thursday Legs, 2,190 kcal, 7h 20m sleep'],
    ['2026-12-26', 'Saturday, not here yet', 'Saturday Not here yet'],
  ])('reads %s when selected', async (date, label, expected) => {
    await show();
    expect(moon(date)).toHaveProp('accessibilityLabel', label);

    await fireEvent.press(moon(date));

    expect(note()).toHaveTextContent(expected, { exact: true });
    expect(moon(date)).toBeSelected();
    expect(moon('2026-12-25')).not.toBeSelected();
  });

  it.each<[string, Partial<WeekDay>, string]>([
    ['workouts', { workouts: [] }, 'Monday 78. 2,190 kcal, 7h 20m sleep'],
    [
      'logged food',
      { nutrition: { entry_count: 0, consumed: { calories_kcal: 0 } } },
      'Monday 78. Legs, 7h 20m sleep',
    ],
    ['sleep', { recovery: { sleep_minutes: null } }, 'Monday 78. Legs, 2,190 kcal'],
    [
      'details',
      { ...nothing, alignment_score: 0 },
      'Monday 0',
    ],
  ])('leaves out a day without %s', async (_name, extra, expected) => {
    const days = [day('2026-12-21', extra), ...DAYS.slice(1)];
    await show({ briefing: briefing({ data: briefingData({ days }) }) });

    await fireEvent.press(moon('2026-12-21'));

    expect(note()).toHaveTextContent(expected, { exact: true });
  });

  it('returns to today when the picked day is gone', async () => {
    await show();
    await fireEvent.press(moon('2026-12-21'));

    const days = DAYS.map((d) => ({ ...d, date: d.date.replace('2026-12-2', '2027-01-0') }));
    await screen.rerender(section({ briefing: briefing({ data: briefingData({ days }) }) }));

    expect(note()).toHaveTextContent(/^Today/);
  });

  it('gives each day a target of at least 44 by 44', async () => {
    await show();

    expect(StyleSheet.flatten(moon('2026-12-21').props.style)).toMatchObject({
      minWidth: 44,
      minHeight: 44,
    });
  });

  it.each([
    ['metric', '1,000 kg', '5.00 km', '4,200 kg'],
    ['imperial', '2,205 lb', '3.11 mi', '9,259 lb'],
  ] as const)('shows the totals in %s units', async (unitSystem, volume, distance, last) => {
    await show({ unitSystem });

    expect(text('home-weekly-sessions')).toHaveTextContent('3');
    expect(text('home-weekly-volume')).toHaveTextContent(volume);
    expect(text('home-weekly-distance')).toHaveTextContent(distance);
    expect(text('home-weekly-streak-tag')).toHaveTextContent('6');
    expect(text('home-weekly-pr-tag')).toHaveTextContent('2');
    await fireEvent.press(
      screen.getByRole('button', { name: `Open last session Pull day, ${last}` }),
    );
    expect(onOpenSession).toHaveBeenCalledWith('s1');
  });

  it.each([
    [{}, 'Open last session Pull day, 4,200 kg', 'volume'],
    [
      { total_volume_kg: 0, total_distance_km: 5 },
      'Open last session Pull day, 5.00 km',
      'distance',
    ],
    [{ total_volume_kg: 0 }, 'Open last session Pull day', null],
  ] as const)('reads a last session with %j', async (extra, name, icon) => {
    await show({
      summary: summary({ data: summaryData({ last_session: session(extra) }) }),
    });

    expect(screen.getByRole('button', { name })).toBeOnTheScreen();
    for (const metric of ['volume', 'distance'] as const) {
      expect(drawn('home-weekly-last-button', metric)).toHaveLength(metric === icon ? 1 : 0);
    }
  });

  it('shows an icon in place of the Volume and Distance names, which stay accessible', async () => {
    await show();

    for (const [name, value, icon] of [
      ['Volume', '1,000 kg', 'volume'],
      ['Distance', '5.00 km', 'distance'],
    ] as const) {
      expect(screen.queryByText(name)).toBeNull();
      const stat = screen.getByLabelText(`${name}, ${value}`);
      expect(stat.queryAll((node) => node.props.d === ICON_PATHS[icon])).toHaveLength(1);
      expect(within(stat).getByRole('img', { name })).toBeOnTheScreen();
    }
    expect(screen.getByText('Sessions')).toBeOnTheScreen();
    expect(screen.getByText('Weeks in a row')).toBeOnTheScreen();
    expect(screen.getByText('Records')).toBeOnTheScreen();
  });

  it.each([
    [0, false],
    [1, true],
  ])('shows records for a count of %i: %s', async (pr_count_this_week, shown) => {
    await show({ summary: summary({ data: summaryData({ pr_count_this_week }) }) });

    expect(screen.queryByTestId('home-weekly-pr-tag') !== null).toBe(shown);
  });

  it('shows no last session when there is none', async () => {
    await show({ summary: summary({ data: summaryData({ last_session: null }) }) });

    expect(screen.queryByTestId('home-weekly-last-button')).toBeNull();
  });

  it('opens the weekly briefing', async () => {
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Open weekly briefing' }));

    expect(onOpenBriefing).toHaveBeenCalled();
  });

  it('has a skeleton for each request', async () => {
    await show({
      briefing: briefing({ data: null, loading: true }),
      summary: summary({ data: null, loading: true }),
    });

    expect(text('home-alignment-loading')).toBeOnTheScreen();
    expect(text('home-weekly-loading')).toBeOnTheScreen();
  });

  it('shows the totals while the briefing loads', async () => {
    await show({ briefing: briefing({ data: null, loading: true }) });

    expect(text('home-alignment-loading')).toBeOnTheScreen();
    expect(text('home-weekly-sessions')).toBeOnTheScreen();
  });

  it('shows the briefing while the totals load', async () => {
    await show({ summary: summary({ data: null, loading: true }) });

    expect(text('home-weekly-loading')).toBeOnTheScreen();
    expect(note()).toBeOnTheScreen();
  });

  it('keeps the totals when only the briefing failed, and retries it', async () => {
    await show({ briefing: briefing({ data: null, error: 'No briefing.' }) });

    expect(text('home-alignment-error')).toHaveTextContent(/No briefing\./);
    expect(screen.queryByTestId('home-weekly-error')).toBeNull();
    expect(screen.queryByTestId('home-alignment-loading')).toBeNull();
    expect(text('home-weekly-sessions')).toBeOnTheScreen();
    await fireEvent.press(text('home-alignment-error-retry'));
    expect(retryBriefing).toHaveBeenCalled();
    expect(retrySummary).not.toHaveBeenCalled();
  });

  it('keeps the briefing when only the summary failed, and retries it', async () => {
    await show({ summary: summary({ data: null, error: 'No totals.' }) });

    expect(text('home-weekly-error')).toHaveTextContent(/No totals\./);
    expect(screen.queryByTestId('home-alignment-error')).toBeNull();
    expect(screen.queryByTestId('home-weekly-loading')).toBeNull();
    expect(note()).toBeOnTheScreen();
    await fireEvent.press(text('home-weekly-error-retry'));
    expect(retrySummary).toHaveBeenCalled();
    expect(retryBriefing).not.toHaveBeenCalled();
  });

  it('keeps the data under both errors', async () => {
    await show({
      briefing: briefing({ error: 'No briefing.' }),
      summary: summary({ error: 'No totals.' }),
    });

    expect(text('home-alignment-error')).toBeOnTheScreen();
    expect(text('home-weekly-error')).toBeOnTheScreen();
    expect(note()).toBeOnTheScreen();
    expect(text('home-weekly-sessions')).toBeOnTheScreen();
  });

  it('selects a past day in the current week while keeping the "This week" heading', async () => {
    await show({
      selectedDate: '2026-12-23',
      today: '2026-12-25',
      briefing: briefing({ data: briefingData({ is_current_week: true }) }),
    });

    expect(screen.getByRole('header')).toHaveTextContent('This week');
    expect(moon('2026-12-23')).toBeSelected();
    expect(moon('2026-12-25')).not.toBeSelected();
    expect(note()).toHaveTextContent('Wednesday No score');

    await fireEvent.press(moon('2026-12-21'));
    expect(moon('2026-12-21')).toBeSelected();

    await screen.rerender(
      section({
        selectedDate: '2026-12-24',
        today: '2026-12-25',
        briefing: briefing({ data: briefingData({ is_current_week: true }) }),
      }),
    );
    expect(moon('2026-12-24')).toBeSelected();
    expect(note()).toHaveTextContent(/^Thursday/);
  });

  it('names a past week across years and omits "yet" when empty', async () => {
    const crossYearDays: WeekDay[] = [
      day('2025-12-29'),
      day('2025-12-30'),
      day('2025-12-31'),
      day('2026-01-01'),
      day('2026-01-02'),
      day('2026-01-03'),
      day('2026-01-04'),
    ];
    await show({
      selectedDate: '2026-01-01',
      today: '2026-01-10',
      briefing: briefing({
        data: briefingData({
          is_current_week: false,
          week_start_date: '2025-12-29',
          week_end_date: '2026-01-04',
          alignment_score: null,
          delta_vs_previous_week: null,
          days: crossYearDays,
        }),
      }),
    });

    expect(screen.getByRole('header')).toHaveTextContent('29 December to 4 January 2026');
    expect(moon('2026-01-01')).toBeSelected();
    expect(text('home-alignment-empty')).toHaveTextContent('No data for this week');
    expect(screen.queryByText(/yet/)).toBeNull();
  });
});
