import { strFromU8, strToU8, unzipSync } from 'fflate';

/** Request body cap (design Section 4, D7). */
export const MAX_CHUNK_BODY_BYTES = 5 * 1024 * 1024;
/** CSV rows per chunk (design Section 4, D7). */
export const MAX_CHUNK_CSV_ROWS = 20000;
/** Files per chunk (design Section 3.4; the API rejects more with 422). */
export const MAX_CHUNK_FILES = 1000;
/** Packing stays 5% under the body cap. */
export const CHUNK_MARGIN = 0.95;
/** Bump when the packing rules change: resume state from another version is ignored. */
export const CHUNK_LIMITS_VERSION = 2;

// Room for the JSON envelope: kind, export_id, category and braces.
const ENVELOPE_BYTES = 1024;
// Per-file allowance for the `name`/`content` keys, quotes and separators.
const FILE_OVERHEAD_BYTES = 40;

export const EXCLUDED_CATEGORIES: ReadonlySet<string> = new Set([
  'com.samsung.shealth.badge',
  'com.samsung.shealth.preferences',
  'com.samsung.shealth.service_preferences',
  'com.samsung.shealth.social.service_status',
  'com.samsung.shealth.report',
  'com.samsung.shealth.food_favorite',
  'com.samsung.shealth.food_frequent',
  'com.samsung.health.user_profile',
]);

const FIRST_CATEGORY = 'com.samsung.shealth.exercise';
// Only digits as timestamp, so `exercise.weather` is its own category.
const CSV_ENTRY = /(?:^|\/)(com\.samsung\.[^/]+?)\.(\d+)\.csv$/;
const JSON_ENTRY = /(?:^|\/)jsons\/([^/]+)\/[^/]+\/([^/]+\.json)$/;

export interface ChunkLimits {
  maxBodyBytes: number;
  maxRows: number;
  maxFiles: number;
}

const DEFAULT_LIMITS: ChunkLimits = {
  maxBodyBytes: MAX_CHUNK_BODY_BYTES,
  maxRows: MAX_CHUNK_CSV_ROWS,
  maxFiles: MAX_CHUNK_FILES,
};

/** `startRecord`/`endRecord` are half-open indexes into the records of the CSV (0 and 1 are metadata and header). */
type PlannedChunkBody = { category: string } & (
  | { kind: 'csv'; entry: string; startRecord: number; endRecord: number }
  | { kind: 'files'; entries: string[] }
);
export type PlannedChunk = PlannedChunkBody & { number: number };

export interface ChunkPlan {
  chunks: PlannedChunk[];
  /** Files larger than one request, not sent (`file_too_large`). */
  fileTooLarge: number;
  /** CSV rows larger than one request, not sent. */
  oversizedRows: number;
  entryCount: number;
  exportStamp: string;
}

export type MaterializedChunk =
  | { kind: 'csv'; category: string; csv: string }
  | {
      kind: 'files';
      category: string;
      files: { name: string; content: unknown }[];
      /** Files that were not valid JSON and are left out. */
      unreadable: number;
    };

/**
 * Splits CSV text into records at newlines that are outside quoted fields.
 * Like Python's `csv.reader` (the server parser), a quote is special only at the start of a field.
 * A trailing `\r` of a CRLF terminator is dropped; a final empty record is not returned.
 */
export function splitCsvRecords(text: string): string[] {
  const records: string[] = [];
  let inQuotes = false;
  let fieldStart = true;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    if (inQuotes) {
      if (ch === 34) {
        if (text.charCodeAt(i + 1) === 34) {
          i += 1; // escaped quote
        } else {
          inQuotes = false;
        }
      }
    } else if (ch === 34 && fieldStart) {
      inQuotes = true;
      fieldStart = false;
    } else if (ch === 10) {
      const end = i > start && text.charCodeAt(i - 1) === 13 ? i - 1 : i;
      records.push(text.slice(start, end));
      start = i + 1;
      fieldStart = true;
    } else {
      fieldStart = ch === 44;
    }
  }
  if (start < text.length) {
    records.push(text.slice(start));
  }
  return records;
}

const byteLength = (s: string): number => strToU8(s).length;

/** Bytes a string adds to the body once serialized as a JSON string value (quotes excluded). */
const jsonStringBytes = (s: string): number => byteLength(JSON.stringify(s)) - 2;

function listEntries(zip: Uint8Array): { name: string; size: number }[] {
  const entries: { name: string; size: number }[] = [];
  // Returning false inflates nothing: only the central directory is read.
  unzipSync(zip, {
    filter: (file) => {
      entries.push({ name: file.name, size: file.originalSize });
      return false;
    },
  });
  return entries;
}

function inflate(zip: Uint8Array, names: ReadonlySet<string>): Record<string, Uint8Array> {
  return unzipSync(zip, { filter: (file) => names.has(file.name) });
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function categoryOrder(a: string, b: string): number {
  if (a === b) return 0;
  if (a === FIRST_CATEGORY) return -1;
  if (b === FIRST_CATEGORY) return 1;
  return compare(a, b);
}

function planCsv(
  zip: Uint8Array,
  entry: string,
  category: string,
  limits: ChunkLimits,
  push: (chunk: PlannedChunkBody) => void,
): number {
  const text = strFromU8(inflate(zip, new Set([entry]))[entry] ?? new Uint8Array());
  const records = splitCsvRecords(text);
  if (records.length < 3) return 0;

  const budget = Math.floor(limits.maxBodyBytes * CHUNK_MARGIN) - ENVELOPE_BYTES;
  const headerBytes = jsonStringBytes(`${records[0]}\n${records[1]}\n`);
  let oversized = 0;
  let start = 2;
  let used = headerBytes;
  let rows = 0;

  const flush = (end: number) => {
    if (rows > 0) push({ kind: 'csv', category, entry, startRecord: start, endRecord: end });
    rows = 0;
    used = headerBytes;
  };

  for (let i = 2; i < records.length; i += 1) {
    const size = jsonStringBytes(`${records[i]}\n`);
    if (headerBytes + size > budget) {
      flush(i);
      oversized += 1;
      start = i + 1;
      continue;
    }
    if (rows === limits.maxRows || used + size > budget) {
      flush(i);
      start = i;
    }
    used += size;
    rows += 1;
  }
  flush(records.length);
  return oversized;
}

/**
 * Builds the deterministic upload plan (design Sections 4 and 5): every CSV chunk first
 * (`com.samsung.shealth.exercise`, then categories by name, rows in file order), then the
 * per-record JSON file chunks by category and record. Only the ZIP directory and one CSV at a time are read.
 */
export function buildChunkPlan(zip: Uint8Array, limits: ChunkLimits = DEFAULT_LIMITS): ChunkPlan {
  const entries = listEntries(zip);
  const budget = Math.floor(limits.maxBodyBytes * CHUNK_MARGIN) - ENVELOPE_BYTES;

  const csvEntries: { category: string; name: string }[] = [];
  const fileEntries = new Map<string, Map<string, { name: string; base: string; size: number }[]>>();
  let exportStamp = '';

  for (const { name, size } of entries) {
    const csvMatch = CSV_ENTRY.exec(name);
    if (csvMatch) {
      if (csvMatch[2] > exportStamp) exportStamp = csvMatch[2];
      if (!EXCLUDED_CATEGORIES.has(csvMatch[1])) csvEntries.push({ category: csvMatch[1], name });
      continue;
    }
    const jsonMatch = JSON_ENTRY.exec(name);
    if (jsonMatch && !EXCLUDED_CATEGORIES.has(jsonMatch[1])) {
      const [, category, base] = jsonMatch;
      const records = fileEntries.get(category) ?? new Map();
      const recordId = base.split('.')[0];
      records.set(recordId, [...(records.get(recordId) ?? []), { name, base, size }]);
      fileEntries.set(category, records);
    }
  }

  const chunks: PlannedChunk[] = [];
  let oversizedRows = 0;
  let fileTooLarge = 0;
  const add = (chunk: PlannedChunkBody) => {
    chunks.push({ ...chunk, number: chunks.length + 1 });
  };

  csvEntries.sort((a, b) => categoryOrder(a.category, b.category) || compare(a.name, b.name));
  for (const { category, name } of csvEntries) {
    oversizedRows += planCsv(zip, name, category, limits, add);
  }

  for (const category of [...fileEntries.keys()].sort(compare)) {
    const records = fileEntries.get(category)!;
    let current: string[] = [];
    let used = 0;
    const flush = () => {
      if (current.length > 0) add({ kind: 'files', category, entries: current });
      current = [];
      used = 0;
    };

    for (const recordId of [...records.keys()].sort(compare)) {
      const fileList = records
        .get(recordId)!
        .sort((a, b) => compare(a.base, b.base))
        .map((f) => ({ name: f.name, size: f.size + f.base.length + FILE_OVERHEAD_BYTES }));
      const sendable = fileList.filter((f) => {
        if (f.size > budget) fileTooLarge += 1;
        return f.size <= budget;
      });
      const total = sendable.reduce((sum, f) => sum + f.size, 0);

      if (used + total <= budget && current.length + sendable.length <= limits.maxFiles) {
        // The whole record fits the open chunk.
        current.push(...sendable.map((f) => f.name));
        used += total;
      } else if (total <= budget && sendable.length <= limits.maxFiles) {
        flush();
        current.push(...sendable.map((f) => f.name));
        used = total;
      } else {
        // The record alone exceeds the cap: split by file.
        for (const f of sendable) {
          if (used + f.size > budget || current.length >= limits.maxFiles) flush();
          current.push(f.name);
          used += f.size;
        }
      }
    }
    flush();
  }

  return { chunks, fileTooLarge, oversizedRows, entryCount: entries.length, exportStamp };
}

/** Inflates only the entries of one chunk and returns the request payload fields. */
export function materializeChunk(zip: Uint8Array, chunk: PlannedChunk): MaterializedChunk {
  if (chunk.kind === 'csv') {
    const text = strFromU8(inflate(zip, new Set([chunk.entry]))[chunk.entry] ?? new Uint8Array());
    const records = splitCsvRecords(text);
    const lines = [records[0], records[1], ...records.slice(chunk.startRecord, chunk.endRecord)];
    return { kind: 'csv', category: chunk.category, csv: `${lines.join('\n')}\n` };
  }

  const data = inflate(zip, new Set(chunk.entries));
  const files: { name: string; content: unknown }[] = [];
  let unreadable = 0;
  for (const entry of chunk.entries) {
    try {
      files.push({ name: entry.slice(entry.lastIndexOf('/') + 1), content: JSON.parse(strFromU8(data[entry])) });
    } catch {
      unreadable += 1;
    }
  }
  return { kind: 'files', category: chunk.category, files, unreadable };
}
