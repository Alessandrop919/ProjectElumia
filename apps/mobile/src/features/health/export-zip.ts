import { strFromU8, unzipSync } from 'fflate';

/** Largest ZIP read on the device. */
export const MAX_ZIP_BYTES = 300 * 1024 * 1024;
/** Largest CSV sent to the API (decision D2). */
export const MAX_CSV_BYTES = 5 * 1024 * 1024;

// Only digits as timestamp: the `weather` sibling and other exercise files do not match.
export const EXERCISE_CSV_ENTRY = /(^|\/)com\.samsung\.shealth\.exercise\.\d+\.csv$/;

/** Carries a message that is safe to show: it never contains file names or file content. */
export class ExportZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExportZipError';
  }
}

export const ZIP_TOO_LARGE = 'This file is larger than 300 MiB and cannot be imported.';
export const ZIP_INVALID = 'This file is not a valid ZIP archive.';
export const CSV_NOT_FOUND =
  'The workout sessions file was not found in this ZIP. Select the Samsung Health export.';
export const CSV_AMBIGUOUS =
  'This ZIP contains more than one workout sessions file and cannot be imported.';
export const CSV_TOO_LARGE = 'The workout sessions file is larger than 5 MiB and cannot be imported.';

/**
 * Returns the text of the single workout sessions CSV inside a Samsung Health export ZIP.
 *
 * shortcut: the whole ZIP is read into memory, limit 300 MiB; upgrade trigger: real exports
 * approach the limit or Android runs out of memory, then read the central directory with ranged
 * file reads instead.
 */
export function extractExerciseCsv(zip: Uint8Array): string {
  let matches = 0;
  let oversized = false;
  let entries: Record<string, Uint8Array>;

  try {
    entries = unzipSync(zip, {
      // Only the matching entry is inflated; a second match is counted but not inflated.
      filter: (file) => {
        if (!EXERCISE_CSV_ENTRY.test(file.name)) {
          return false;
        }
        matches += 1;
        if (matches > 1) {
          return false;
        }
        if (file.originalSize > MAX_CSV_BYTES) {
          oversized = true;
          return false;
        }
        return true;
      },
    });
  } catch {
    throw new ExportZipError(ZIP_INVALID);
  }

  if (matches === 0) {
    throw new ExportZipError(CSV_NOT_FOUND);
  }
  if (matches > 1) {
    throw new ExportZipError(CSV_AMBIGUOUS);
  }
  if (oversized) {
    throw new ExportZipError(CSV_TOO_LARGE);
  }

  const [data] = Object.values(entries);
  // The declared size can differ from the real one: check the inflated bytes too.
  if (!data || data.length > MAX_CSV_BYTES) {
    throw new ExportZipError(CSV_TOO_LARGE);
  }
  return strFromU8(data);
}
