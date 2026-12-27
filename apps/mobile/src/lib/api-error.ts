import type { ErrorResponse } from '@elumia/api-client';

export interface ParsedApiError {
  message: string;
  fieldErrors: Record<string, string>;
}

/**
 * Extracts a human-readable summary and optional field-level validation errors
 * from FastAPI `ErrorResponse` payloads or thrown network errors.
 */
export function parseApiError(error: unknown, fallbackMessage: string): ParsedApiError {
  const fieldErrors: Record<string, string> = {};

  if (error && typeof error === 'object' && 'error' in error) {
    const envelope = error as ErrorResponse;
    const detailList = envelope.error?.details;

    if (Array.isArray(detailList)) {
      for (const item of detailList) {
        if (!item || typeof item !== 'object') {
          continue;
        }
        const record = item as { loc?: unknown; msg?: unknown };
        if (typeof record.msg !== 'string' || !record.msg.trim()) {
          continue;
        }
        if (Array.isArray(record.loc) && record.loc.length > 0) {
          const fieldKey = String(record.loc[record.loc.length - 1]);
          if (fieldKey && !fieldErrors[fieldKey]) {
            fieldErrors[fieldKey] = record.msg.trim();
          }
        }
      }
    }

    const message =
      typeof envelope.error?.message === 'string' && envelope.error.message.trim().length > 0
        ? envelope.error.message.trim()
        : fallbackMessage;

    return { message, fieldErrors };
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return { message: error.message.trim(), fieldErrors };
  }

  return { message: fallbackMessage, fieldErrors };
}
