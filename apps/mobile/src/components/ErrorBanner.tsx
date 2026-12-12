import type { ErrorResponse } from '@elumia/api-client';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export interface ErrorBannerProps {
  message: string | null | undefined;
  onRetry?: () => void;
  retryLabel?: string;
  onDismiss?: () => void;
  testID?: string;
}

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

export function ErrorBanner({
  message,
  onRetry,
  retryLabel = 'Retry',
  onDismiss,
  testID = 'error-banner',
}: ErrorBannerProps) {
  if (!message || !message.trim()) {
    return null;
  }

  return (
    <View accessibilityRole="alert" testID={testID} style={styles.container}>
      <Text testID={`${testID}-message`} style={styles.message}>
        {message}
      </Text>
      {onRetry || onDismiss ? (
        <View style={styles.actions}>
          {onRetry ? (
            <Pressable
              accessibilityRole="button"
              testID={`${testID}-retry`}
              style={styles.retryButton}
              onPress={onRetry}
            >
              <Text style={styles.retryText}>{retryLabel}</Text>
            </Pressable>
          ) : null}
          {onDismiss ? (
            <Pressable
              accessibilityRole="button"
              testID={`${testID}-dismiss`}
              style={styles.dismissButton}
              onPress={onDismiss}
            >
              <Text style={styles.dismissText}>Dismiss</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    padding: 12,
    gap: 10,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: '#991B1B',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  retryButton: {
    backgroundColor: '#DC2626',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  dismissButton: {
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  dismissText: {
    color: '#991B1B',
    fontSize: 13,
    fontWeight: '600',
  },
});
