import { isToday, lastDoneText, pickNextTemplate } from '@/features/home/next-template';

// The QuickLogSheet module, which owns the date helper, imports the router.
jest.mock('expo-router', () => ({ router: {} }));

const template = (id: string, last_used_at: string | null, created_at = '2026-01-01T00:00:00Z') => ({
  id,
  last_used_at,
  created_at,
});

describe('pickNextTemplate', () => {
  it('returns null without templates', () => {
    expect(pickNextTemplate([])).toBeNull();
  });

  it('takes the used one with the oldest use, ahead of unused ones', () => {
    const templates = [
      template('unused', null, '2025-01-01T00:00:00Z'),
      template('recent', '2026-12-20T10:00:00Z'),
      template('old', '2026-12-01T10:00:00Z'),
    ];
    expect(pickNextTemplate(templates)?.id).toBe('old');
    // The given list keeps its order.
    expect(templates[0].id).toBe('unused');
  });

  it('takes the one created first when none was used', () => {
    expect(
      pickNextTemplate([
        template('b', null, '2026-03-01T00:00:00Z'),
        template('a', null, '2026-02-01T00:00:00Z'),
      ])?.id,
    ).toBe('a');
  });

  it('compares instants, not their text', () => {
    expect(
      pickNextTemplate([
        template('utc', '2026-12-01T10:00:00Z'),
        template('offset', '2026-12-01T11:00:00+02:00'),
      ])?.id,
    ).toBe('offset');
  });

  it('breaks a tie on last use by creation, then by id', () => {
    const used = '2026-12-01T10:00:00Z';
    expect(
      pickNextTemplate([
        template('a', used, '2026-02-01T00:00:00Z'),
        template('b', used, '2026-01-01T00:00:00Z'),
      ])?.id,
    ).toBe('b');
    expect(pickNextTemplate([template('b', used), template('a', used)])?.id).toBe('a');
    expect(pickNextTemplate([template('b', null), template('a', null)])?.id).toBe('a');
  });
});

// Kiritimati is UTC+14 and Pago Pago UTC-11, so no device zone agrees with both.
describe.each([
  ['Pacific/Kiritimati', '2026-12-24T10:00:00Z', '2026-12-25T10:00:00Z'],
  ['Pacific/Pago_Pago', '2026-12-25T11:00:00Z', '2026-12-26T11:00:00Z'],
])('today in %s', (timeZone, start, end) => {
  const at = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();
  const now = new Date(at(start, 12 * 3_600_000));

  it.each([
    ['just before midnight', at(start, -1), false],
    ['at midnight', start, true],
    ['just before the next midnight', at(end, -1), true],
    ['at the next midnight', end, false],
  ])('%s', (_name, iso, expected) => {
    expect(isToday(iso, now, timeZone)).toBe(expected);
  });

  it.each([
    [at(start, 0), 'Last done today'],
    [at(start, -1), 'Last done yesterday'],
    [at(start, -86_400_000), 'Last done yesterday'],
    [at(start, -86_400_001), 'Last done 2 days ago'],
    [end, 'Last done today'],
  ])('reads a last use at %s', (iso, text) => {
    expect(lastDoneText(iso, now, timeZone)).toBe(text);
  });
});

describe('unreadable input', () => {
  const now = new Date('2026-12-25T12:00:00Z');

  it.each([null, 'not a date'])('reads %s as never used', (value) => {
    expect(lastDoneText(value, now, 'Europe/Rome')).toBe('Never used');
  });

  it('is not today without a readable date', () => {
    expect(isToday('not a date', now, 'Europe/Rome')).toBe(false);
    expect(isToday('not a date', now, null)).toBe(false);
  });

  it.each([null, 'Nowhere/City'])('falls back to the device day with the zone %s', (zone) => {
    expect(isToday(now.toISOString(), now, zone)).toBe(true);
  });
});
