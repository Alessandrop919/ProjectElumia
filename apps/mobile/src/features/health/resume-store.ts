import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

/** Storage location: one slot per device; the key inside the state ties it to one ZIP. */
const WEB_STORAGE_KEY = 'elumia.health-archive-resume';
const FILE_NAME = 'health-archive-resume.json';

export interface ResumeBackend {
  read(): Promise<string | null>;
  write(content: string): Promise<void>;
  remove(): Promise<void>;
}

/** Counts per category and outcome (`added`, `updated`, `skipped_*`…). Numbers only. */
export type CategoryCounts = Record<string, number>;

/**
 * Resume state. It holds identifiers, chunk numbers and counts: no health values and no
 * file names (the ZIP name contains the account name).
 */
export interface ResumeState {
  key: string;
  generation: string;
  limitsVersion: number;
  committed: number[];
  counts: Record<string, CategoryCounts>;
}

/** The ZIP is identified by size, entry count and export stamp, not by its file name. */
export function resumeKey(parts: { zipSize: number; entryCount: number; exportStamp: string }): string {
  return `${parts.zipSize}:${parts.entryCount}:${parts.exportStamp}`;
}

export function newResumeState(key: string, generation: string, limitsVersion: number): ResumeState {
  return { key, generation, limitsVersion, committed: [], counts: {} };
}

/** Returns a new state with the chunk marked committed (once) and its counts added. */
export function recordCommitted(
  state: ResumeState,
  chunkNumber: number,
  category: string,
  counts: CategoryCounts,
): ResumeState {
  if (state.committed.includes(chunkNumber)) return state;
  const merged: CategoryCounts = { ...state.counts[category] };
  for (const [name, value] of Object.entries(counts)) {
    merged[name] = (merged[name] ?? 0) + value;
  }
  return {
    ...state,
    committed: [...state.committed, chunkNumber].sort((a, b) => a - b),
    counts: { ...state.counts, [category]: merged },
  };
}

const isNumberMap = (v: unknown): v is Record<string, number> =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every((n) => typeof n === 'number');

function parseState(raw: string): ResumeState | null {
  try {
    const v = JSON.parse(raw) as Partial<ResumeState> | null;
    if (
      v &&
      typeof v.key === 'string' &&
      typeof v.generation === 'string' &&
      typeof v.limitsVersion === 'number' &&
      Array.isArray(v.committed) &&
      v.committed.every((n) => Number.isInteger(n)) &&
      typeof v.counts === 'object' &&
      v.counts !== null &&
      Object.values(v.counts).every(isNumberMap)
    ) {
      return {
        key: v.key,
        generation: v.generation,
        limitsVersion: v.limitsVersion,
        committed: v.committed,
        counts: v.counts,
      };
    }
  } catch {
    // Corrupt content is treated as no saved state.
  }
  return null;
}

export function createResumeStore(backend: ResumeBackend) {
  return {
    /** The saved state, only when it belongs to this ZIP key and these chunk limits. */
    async load(key: string, limitsVersion: number): Promise<ResumeState | null> {
      const raw = await backend.read();
      const state = raw === null ? null : parseState(raw);
      return state && state.key === key && state.limitsVersion === limitsVersion ? state : null;
    },
    save: (state: ResumeState): Promise<void> => backend.write(JSON.stringify(state)),
    clear: (): Promise<void> => backend.remove(),
  };
}

export function webBackend(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): ResumeBackend {
  return {
    read: async () => storage.getItem(WEB_STORAGE_KEY),
    write: async (content) => storage.setItem(WEB_STORAGE_KEY, content),
    remove: async () => storage.removeItem(WEB_STORAGE_KEY),
  };
}

export function fileBackend(): ResumeBackend {
  const file = () => new File(Paths.document, FILE_NAME);
  return {
    read: async () => {
      const f = file();
      return f.exists ? f.text() : null;
    },
    write: async (content) => {
      const f = file();
      if (!f.exists) f.create();
      f.write(content);
    },
    remove: async () => {
      const f = file();
      if (f.exists) f.delete();
    },
  };
}

/**
 * shortcut: Web `localStorage` quota is about 5 MB and the state is a few kB; upgrade trigger:
 * the committed list grows past the quota, then store it as ranges.
 */
export function getResumeStore() {
  if (Platform.OS !== 'web') return createResumeStore(fileBackend());
  // No storage (for example during static rendering): nothing is saved, nothing resumes.
  const storage = typeof localStorage === 'undefined' ? null : localStorage;
  return createResumeStore(
    storage ? webBackend(storage) : { read: async () => null, write: async () => {}, remove: async () => {} },
  );
}
