import {
  completeHealthArchiveImport,
  importHealthArchiveChunk,
  startHealthArchiveImport,
} from '@elumia/api-client';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { parseApiError } from '@/components/ErrorBanner';
import { apiClient } from '@/lib/api';

import { buildChunkPlan, CHUNK_LIMITS_VERSION, type ChunkPlan, materializeChunk } from './chunk-plan';
import { ExportZipError, MAX_ZIP_BYTES, ZIP_TOO_LARGE } from './export-zip';
import {
  type CategoryCounts,
  getResumeStore,
  newResumeState,
  recordCommitted,
  type ResumeState,
  resumeKey,
} from './resume-store';

export const IMPORT_ERROR = 'Unable to import your data. Check your connection and try again.';
export const CONSENT_ERROR = 'Accept the health data consent before importing.';
export const NO_DATA_ERROR = 'The export holds no data that can be imported.';
export const READ_ERROR = 'The selected file could not be read.';
export const SUPERSEDED_MESSAGE =
  'This import was replaced or your imported data was deleted. Nothing more was sent. Press Import to start again.';

export interface CategoryProgress {
  category: string;
  committed: number;
  total: number;
}

export interface ImportProgress {
  committed: number;
  total: number;
  categories: CategoryProgress[];
}

export interface CategoryResult {
  category: string;
  added: number;
  updated: number;
  unchanged: number;
  skipped: number;
}

export interface ImportResult {
  categories: CategoryResult[];
  /** Files or rows larger than one request: never sent. */
  notSent: number;
}

export type ImportState =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'uploading'; progress: ImportProgress }
  | { status: 'cancelled'; progress: ImportProgress }
  | { status: 'superseded' }
  | { status: 'done'; result: ImportResult }
  | { status: 'error'; message: string; consentRequired: boolean };

const ZIP_TYPES = ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'];

function assertZipSize(asset: DocumentPicker.DocumentPickerAsset) {
  if (asset.size != null && asset.size > MAX_ZIP_BYTES) {
    throw new ExportZipError(ZIP_TOO_LARGE);
  }
}

async function readZipBytes(asset: DocumentPicker.DocumentPickerAsset): Promise<Uint8Array> {
  if (Platform.OS === 'web') {
    assertZipSize(asset);
    if (!asset.file) {
      throw new ExportZipError(READ_ERROR);
    }
    return new Uint8Array(await asset.file.arrayBuffer());
  }
  const cached = new File(asset.uri);
  try {
    // Checked inside the try so that the cached copy is deleted when the file is rejected.
    assertZipSize(asset);
    return await cached.bytes();
  } finally {
    // The picker copied the user's health export into the app cache: do not leave it there.
    try {
      cached.delete();
    } catch {
      // Already gone.
    }
  }
}

function progressOf(plan: ChunkPlan, committed: readonly number[]): ImportProgress {
  const done = new Set(committed);
  const byCategory = new Map<string, CategoryProgress>();
  for (const chunk of plan.chunks) {
    const row = byCategory.get(chunk.category) ?? { category: chunk.category, committed: 0, total: 0 };
    row.total += 1;
    if (done.has(chunk.number)) row.committed += 1;
    byCategory.set(chunk.category, row);
  }
  return {
    committed: plan.chunks.filter((c) => done.has(c.number)).length,
    total: plan.chunks.length,
    categories: [...byCategory.values()],
  };
}

/**
 * shortcut: rows and files of a category are counted together (added, updated, unchanged, skipped);
 * upgrade trigger: the result screen must tell rows from files, then keep two sets of counts.
 */
function countsOf(
  data: Awaited<ReturnType<typeof importHealthArchiveChunk>>['data'],
  unreadable: number,
): CategoryCounts {
  if (!data) return { skipped: unreadable };
  const skipped = Object.values(data.skipped).reduce((sum, n) => sum + n, unreadable);
  return data.kind === 'csv'
    ? { added: data.added, updated: data.updated, unchanged: data.unchanged, skipped }
    : { added: data.files_added, updated: data.files_updated, unchanged: data.files_unchanged, skipped };
}

function resultOf(plan: ChunkPlan, state: ResumeState): ImportResult {
  const categories = progressOf(plan, []).categories.map(({ category }) => {
    const c = state.counts[category] ?? {};
    return {
      category,
      added: c.added ?? 0,
      updated: c.updated ?? 0,
      unchanged: c.unchanged ?? 0,
      skipped: c.skipped ?? 0,
    };
  });
  return { categories, notSent: plan.fileTooLarge + plan.oversizedRows };
}

/** Maps a failed response to the state to show; 401 goes idle (the session handler takes over). */
function failureState(response: Response | undefined, error: unknown): ImportState {
  const status = response?.status;
  if (status === 401) return { status: 'idle' };
  if (status === 409) return { status: 'superseded' };
  return {
    status: 'error',
    message: parseApiError(error, IMPORT_ERROR).message,
    consentRequired: status === 403,
  };
}

/**
 * Picks the Samsung Health export ZIP, plans its chunks and uploads them in order, resuming from the
 * first chunk the device has not seen committed. Health values stay in memory for one chunk at a time:
 * the ZIP, its chunks and their content are never logged or persisted (the resume state holds numbers only).
 */
export function useSamsungImport() {
  const [state, setState] = useState<ImportState>({ status: 'idle' });
  // Kept in memory only so that Retry and resume after a failure or a cancel need no new pick.
  const zipRef = useRef<Uint8Array | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      zipRef.current = null;
    };
  }, []);

  const update = useCallback((next: ImportState) => {
    if (mountedRef.current) {
      setState(next);
    }
  }, []);

  const run = useCallback(
    async (zip: Uint8Array) => {
      const controller = new AbortController();
      abortRef.current = controller;
      const { signal } = controller;
      const store = getResumeStore();
      let plan: ChunkPlan | null = null;
      let resume: ResumeState | null = null;

      // After `reset` the controller is no longer current: the idle state must stay.
      const cancelled = () => {
        if (plan && abortRef.current === controller) {
          update({ status: 'cancelled', progress: progressOf(plan, resume?.committed ?? []) });
        }
      };

      const stopped = (next: ImportState) => {
        if (next.status === 'superseded') {
          zipRef.current = null;
          void store.clear().catch(() => {});
        }
        update(next);
      };

      try {
        plan = buildChunkPlan(zip);
        if (plan.chunks.length === 0) {
          zipRef.current = null;
          update({ status: 'error', message: NO_DATA_ERROR, consentRequired: false });
          return;
        }
        const key = resumeKey({
          zipSize: zip.length,
          entryCount: plan.entryCount,
          exportStamp: plan.exportStamp,
        });
        resume = await store.load(key, CHUNK_LIMITS_VERSION);
        update({ status: 'uploading', progress: progressOf(plan, resume?.committed ?? []) });

        if (!resume) {
          const started = await startHealthArchiveImport({ client: apiClient, signal });
          if (!started.data) {
            if (signal.aborted) {
              cancelled();
            } else {
              stopped(failureState(started.response, started.error));
            }
            return;
          }
          resume = newResumeState(key, started.data.generation, CHUNK_LIMITS_VERSION);
          await store.save(resume);
        }

        for (const chunk of plan.chunks) {
          if (resume.committed.includes(chunk.number)) continue;
          if (signal.aborted) {
            cancelled();
            return;
          }
          const material = materializeChunk(zip, chunk);
          const unreadable = material.kind === 'files' ? material.unreadable : 0;
          let counts: CategoryCounts;
          if (material.kind === 'files' && material.files.length === 0) {
            // Nothing readable to send: the chunk is settled on the device.
            counts = countsOf(undefined, unreadable);
          } else {
            const response = await importHealthArchiveChunk({
              client: apiClient,
              path: { generation: resume.generation },
              body:
                material.kind === 'csv'
                  ? { kind: 'csv', export_id: plan.exportStamp, csv: material.csv }
                  : { kind: 'files', export_id: plan.exportStamp, category: material.category, files: material.files },
              signal,
            });
            if (!response.data) {
              if (signal.aborted) {
                cancelled();
              } else {
                stopped(failureState(response.response, response.error));
              }
              return;
            }
            counts = countsOf(response.data, unreadable);
          }
          // A response that arrived is recorded even if Cancel was pressed meanwhile: it is committed.
          resume = recordCommitted(resume, chunk.number, chunk.category, counts);
          await store.save(resume);
          update({ status: 'uploading', progress: progressOf(plan, resume.committed) });
        }

        const completed = await completeHealthArchiveImport({
          client: apiClient,
          path: { generation: resume.generation },
          signal,
        });
        if (!completed.data) {
          if (signal.aborted) {
            cancelled();
          } else {
            stopped(failureState(completed.response, completed.error));
          }
          return;
        }
        zipRef.current = null;
        // The server finished: a storage failure here must not turn the import into an error.
        await store.clear().catch(() => {});
        update({ status: 'done', result: resultOf(plan, resume) });
      } catch (err) {
        if (signal.aborted && plan) {
          cancelled();
          return;
        }
        update({
          status: 'error',
          message: err instanceof ExportZipError ? err.message : parseApiError(err, IMPORT_ERROR).message,
          consentRequired: false,
        });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [update],
  );

  const start = useCallback(async () => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    try {
      // Retry after a failure or a cancel reuses the ZIP already read.
      if (zipRef.current === null) {
        const picked = await DocumentPicker.getDocumentAsync({
          type: ZIP_TYPES,
          copyToCacheDirectory: true,
          multiple: false,
        });
        if (picked.canceled || picked.assets.length === 0) {
          return;
        }
        update({ status: 'reading' });
        zipRef.current = await readZipBytes(picked.assets[0]);
      }
      await run(zipRef.current);
    } catch (err) {
      zipRef.current = null;
      update({
        status: 'error',
        message: err instanceof ExportZipError ? err.message : READ_ERROR,
        consentRequired: false,
      });
    } finally {
      busyRef.current = false;
    }
  }, [run, update]);

  /** Aborts the request in flight; the committed chunks stay saved for a later resume. */
  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  /** Forgets the ZIP and the saved resume state (after the imported data is deleted). */
  const reset = useCallback(() => {
    const controller = abortRef.current;
    abortRef.current = null;
    controller?.abort();
    zipRef.current = null;
    void getResumeStore().clear().catch(() => {});
    update({ status: 'idle' });
  }, [update]);

  return { state, start, cancel, reset };
}
