// Texts about a week and its days, shared by Home and the Weekly Briefing.
// A date is `YYYY-MM-DD`, so it is read as UTC and no time zone can move it.

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const utc = (date: string) => new Date(`${date}T00:00:00Z`);

export const weekdayOf = (date: string) => WEEKDAYS[utc(date).getUTCDay()];

/** Such as "25 December". */
export const monthDayText = (date: string) =>
  `${utc(date).getUTCDate()} ${MONTHS[utc(date).getUTCMonth()]}`;

/** Such as "Friday 25 December". */
export const dayText = (date: string) => `${weekdayOf(date)} ${monthDayText(date)}`;

/**
 * Such as "21 to 27 December" or "28 September to 4 October". The year of the end follows for a
 * week across two years, as "28 December to 3 January 2027", and for a week that does not end in
 * `thisYear`, the year of today.
 */
export function weekText(start: string, end: string, thisYear: number) {
  const from = utc(start);
  const to = utc(end);
  const first = from.getUTCMonth() === to.getUTCMonth() ? from.getUTCDate() : monthDayText(start);
  const named = from.getUTCFullYear() !== to.getUTCFullYear() || to.getUTCFullYear() !== thisYear;
  const year = named ? ` ${to.getUTCFullYear()}` : '';
  return `${first} to ${monthDayText(end)}${year}`;
}

/** The change of a score from the week before. */
export function changeText(delta: number) {
  if (delta === 0) return 'no change';
  return delta > 0 ? `up ${delta}` : `down ${-delta}`;
}

/** Such as "6h 40m sleep". */
export function sleepText(minutes: number) {
  const whole = Math.round(minutes);
  return `${Math.floor(whole / 60)}h ${String(whole % 60).padStart(2, '0')}m sleep`;
}
