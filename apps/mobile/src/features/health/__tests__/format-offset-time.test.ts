import { formatOffsetDateTime } from '../format-offset-time';

describe('formatOffsetDateTime', () => {
  it('shows the time at the record offset', () => {
    expect(formatOffsetDateTime('2026-12-15T09:00:00Z', 60)).toBe('2026-12-15 · 10:00');
  });

  it('supports a negative offset that rolls back to the previous day', () => {
    expect(formatOffsetDateTime('2026-12-15T02:30:00Z', -300)).toBe('2026-12-14 · 21:30');
  });

  it('supports a positive offset that rolls over to the next day and a half-hour zone', () => {
    expect(formatOffsetDateTime('2026-12-31T22:00:00Z', 330)).toBe('2027-01-01 · 03:30');
  });

  it('does not depend on the device timezone', () => {
    expect(formatOffsetDateTime('2026-07-01T12:00:00Z', 0)).toBe('2026-07-01 · 12:00');
  });

  it('returns the input when it is not a date', () => {
    expect(formatOffsetDateTime('nope', 60)).toBe('nope');
  });
});
