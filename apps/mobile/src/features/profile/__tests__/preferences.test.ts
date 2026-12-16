import { LOCALE_OPTIONS, TIMEZONE_OPTIONS, withCurrentOption } from '../preferences';

// Same rules as FastAPI `ProfileUpsertRequest`.
const LOCALE_REGEX = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

describe('regional preference options', () => {
  it('lists every country with its flag and a locale the API accepts', () => {
    const countries = new Set(LOCALE_OPTIONS.map((option) => option.value.split('-')[1]));
    countries.delete(undefined as unknown as string);
    expect(countries.size).toBe(249);
    expect(LOCALE_OPTIONS.every((option) => LOCALE_REGEX.test(option.value))).toBe(true);
    expect(LOCALE_OPTIONS.every((option) => !option.label.includes('undefined'))).toBe(true);
    expect(LOCALE_OPTIONS.find((option) => option.value === 'it-IT')).toEqual({
      value: 'it-IT',
      label: 'Italy (Italian)',
      code: 'it-IT',
      flag: '\u{1F1EE}\u{1F1F9}',
    });
  });

  it('lists each timezone once, under its country', () => {
    expect(new Set(TIMEZONE_OPTIONS.map((option) => option.value)).size).toBe(
      TIMEZONE_OPTIONS.length,
    );
    expect(TIMEZONE_OPTIONS).toHaveLength(419);
    expect(TIMEZONE_OPTIONS.find((option) => option.value === 'America/New_York')?.label).toBe(
      'United States (New York)',
    );
  });

  it('keeps a saved value that is not in the list selectable', () => {
    expect(withCurrentOption(LOCALE_OPTIONS, 'en-IT')[0].value).toBe('en-IT');
    expect(withCurrentOption(LOCALE_OPTIONS, 'it-IT')).toBe(LOCALE_OPTIONS);
  });
});
