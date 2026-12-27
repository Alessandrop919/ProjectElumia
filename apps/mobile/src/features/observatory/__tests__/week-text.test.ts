import {
  changeText,
  dayText,
  monthDayText,
  sleepText,
  weekdayOf,
  weekText,
} from '@/features/observatory/week-text';

describe('week texts', () => {
  it('names a day', () => {
    expect(weekdayOf('2026-12-25')).toBe('Friday');
    expect(monthDayText('2026-12-25')).toBe('25 December');
    expect(dayText('2026-12-25')).toBe('Friday 25 December');
    expect(dayText('2027-01-03')).toBe('Sunday 3 January');
  });

  it.each([
    // Within a month, also up to its first and last day.
    ['2026-12-21', '2026-12-27', '21 to 27 December'],
    ['2026-06-01', '2026-06-07', '1 to 7 June'],
    ['2026-05-25', '2026-05-31', '25 to 31 May'],
    // Across two months.
    ['2026-09-28', '2026-10-04', '28 September to 4 October'],
    ['2026-08-31', '2026-09-06', '31 August to 6 September'],
    // Across two years, and the weeks right next to the change.
    ['2026-12-28', '2027-01-03', '28 December to 3 January 2027'],
    ['2029-12-31', '2030-01-06', '31 December to 6 January 2030'],
    ['2023-12-25', '2023-12-31', '25 to 31 December 2023'],
    ['2024-01-01', '2024-01-07', '1 to 7 January 2024'],
  ])('writes the week %s to %s', (start, end, text) => {
    expect(weekText(start, end, 2026)).toBe(text);
  });

  it.each([
    [2026, '1 to 7 June', '2026-06-01', '2026-06-07'],
    [2027, '1 to 7 June 2026', '2026-06-01', '2026-06-07'],
    [2025, '1 to 7 June 2026', '2026-06-01', '2026-06-07'],
  ])('in %d writes %s', (thisYear, text, start, end) => {
    expect(weekText(start, end, thisYear)).toBe(text);
  });

  it.each([
    [-1, 'down 1'],
    [0, 'no change'],
    [1, 'up 1'],
  ])('writes a change of %d', (delta, text) => {
    expect(changeText(delta)).toBe(text);
  });

  it.each([
    [0, '0h 00m sleep'],
    [59, '0h 59m sleep'],
    [59.5, '1h 00m sleep'],
    [61, '1h 01m sleep'],
    [400, '6h 40m sleep'],
  ])('writes %d minutes of sleep', (minutes, text) => {
    expect(sleepText(minutes)).toBe(text);
  });
});
