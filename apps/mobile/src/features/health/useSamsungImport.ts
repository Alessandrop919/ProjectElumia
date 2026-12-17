import {
  importSamsungHealthExercises,
  type SamsungHealthImportResponse,
} from '@elumia/api-client';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { parseApiError } from '@/components/ErrorBanner';
import { apiClient } from '@/lib/api';

import {
  ExportZipError,
  extractExerciseCsv,
  MAX_ZIP_BYTES,
  ZIP_TOO_LARGE,
} from './export-zip';

export const IMPORT_ERROR = 'Unable to import your data. Check your connection and try again.';
export const CONSENT_ERROR = 'Accept the health data consent before importing.';

export type ImportState =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'uploading' }
  | { status: 'done'; result: SamsungHealthImportResponse }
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
      throw new ExportZipError('The selected file could not be read.');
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

/**
 * Picks the Samsung Health export ZIP, extracts the workout sessions CSV on the device and
 * uploads it. The ZIP, its bytes and the CSV are never logged or persisted.
 */
export function useSamsungImport() {
  const [state, setState] = useState<ImportState>({ status: 'idle' });
  // Kept in memory only so that Retry after a failed upload does not need a new pick.
  const csvRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      csvRef.current = null;
    };
  }, []);

  const update = useCallback((next: ImportState) => {
    if (mountedRef.current) {
      setState(next);
    }
  }, []);

  const upload = useCallback(
    async (csv: string) => {
      update({ status: 'uploading' });
      try {
        const result = await importSamsungHealthExercises({ client: apiClient, body: csv });
        if (result.data) {
          csvRef.current = null;
          update({ status: 'done', result: result.data });
          return;
        }
        if (result.response?.status === 401) {
          update({ status: 'idle' });
          return;
        }
        update({
          status: 'error',
          message: parseApiError(result.error, IMPORT_ERROR).message,
          consentRequired: result.response?.status === 403,
        });
      } catch (err) {
        update({ status: 'error', message: parseApiError(err, IMPORT_ERROR).message, consentRequired: false });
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
      // Retry after a failed upload reuses the CSV already extracted.
      if (csvRef.current !== null) {
        await upload(csvRef.current);
        return;
      }

      const picked = await DocumentPicker.getDocumentAsync({
        type: ZIP_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || picked.assets.length === 0) {
        return;
      }

      update({ status: 'reading' });
      const asset = picked.assets[0];
      const csv = extractExerciseCsv(await readZipBytes(asset));
      csvRef.current = csv;
      await upload(csv);
    } catch (err) {
      update({
        status: 'error',
        message: err instanceof ExportZipError ? err.message : 'The selected file could not be read.',
        consentRequired: false,
      });
    } finally {
      busyRef.current = false;
    }
  }, [update, upload]);

  const reset = useCallback(() => {
    csvRef.current = null;
    update({ status: 'idle' });
  }, [update]);

  return { state, start, reset };
}
