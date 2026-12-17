import { strToU8, zipSync } from 'fflate';

import {
  CSV_AMBIGUOUS,
  CSV_NOT_FOUND,
  CSV_TOO_LARGE,
  ExportZipError,
  extractExerciseCsv,
  MAX_CSV_BYTES,
  ZIP_INVALID,
} from '../export-zip';

const NAME = 'com.samsung.shealth.exercise.20261217093000.csv';

function zip(files: Record<string, string | Uint8Array>): Uint8Array {
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, data]) => [
        name,
        typeof data === 'string' ? strToU8(data) : data,
      ]),
    ),
  );
}

function messageOf(action: () => unknown): string {
  try {
    action();
  } catch (err) {
    expect(err).toBeInstanceOf(ExportZipError);
    return (err as Error).message;
  }
  throw new Error('expected a rejection');
}

describe('extractExerciseCsv', () => {
  it('returns the text of the matching entry and ignores the weather sibling', () => {
    const csv = 'com.samsung.shealth.exercise,1,2\nheader\n"a ""q""",é\n';
    const bytes = zip({
      [NAME]: csv,
      'com.samsung.shealth.exercise.weather.20261217093000.csv': 'weather',
      'com.samsung.shealth.exercise.20261217093000.csv.bak': 'other',
      'jsons/x.json': '{}',
    });
    expect(extractExerciseCsv(bytes)).toBe(csv);
  });

  it('matches an entry inside a nested folder', () => {
    expect(extractExerciseCsv(zip({ [`export/${NAME}`]: 'nested' }))).toBe('nested');
  });

  it('does not match a name that only ends with the pattern', () => {
    expect(
      messageOf(() => extractExerciseCsv(zip({ [`x${NAME}`]: 'no' }))),
    ).toBe(CSV_NOT_FOUND);
  });

  it('rejects a ZIP without the file', () => {
    const bytes = zip({
      'com.samsung.shealth.exercise.weather.20261217093000.csv': 'weather',
    });
    expect(messageOf(() => extractExerciseCsv(bytes))).toBe(CSV_NOT_FOUND);
  });

  it('rejects two matches', () => {
    const bytes = zip({
      [NAME]: 'a',
      'old/com.samsung.shealth.exercise.20250101000000.csv': 'b',
    });
    expect(messageOf(() => extractExerciseCsv(bytes))).toBe(CSV_AMBIGUOUS);
  });

  it('accepts exactly 5 MiB and rejects one byte more', () => {
    const atLimit = new Uint8Array(MAX_CSV_BYTES).fill(97);
    expect(extractExerciseCsv(zip({ [NAME]: atLimit }))).toHaveLength(MAX_CSV_BYTES);

    const over = new Uint8Array(MAX_CSV_BYTES + 1).fill(97);
    expect(messageOf(() => extractExerciseCsv(zip({ [NAME]: over })))).toBe(CSV_TOO_LARGE);
  });

  it('rejects bytes that are not a ZIP without exposing their content', () => {
    expect(messageOf(() => extractExerciseCsv(strToU8('secret not a zip')))).toBe(ZIP_INVALID);
  });
});
