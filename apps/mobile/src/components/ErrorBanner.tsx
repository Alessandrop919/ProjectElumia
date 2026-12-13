import type { ErrorResponse } from '@elumia/api-client';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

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
  const { colors } = useTheme();

  if (!message || !message.trim()) {
    return null;
  }

  return (
    <View
      accessibilityRole="alert"
      testID={testID}
      style={[
        styles.container,
        {
          backgroundColor: colors.dangerTint,
          borderColor: colors.dangerBorder,
          borderLeftColor: colors.danger,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.codePrefix, { color: colors.danger }]}>[ERR]</Text>
        <Text
          testID={`${testID}-message`}
          style={[styles.message, { color: colors.dangerText }]}
        >
          {message}
        </Text>
      </View>

      {onRetry || onDismiss ? (
        <View style={styles.actions}>
          {onRetry ? (
            <Pressable
              accessibilityRole="button"
              testID={`${testID}-retry`}
              style={[
                styles.retryButton,
                {
                  backgroundColor: colors.danger,
                  borderColor: colors.danger,
                },
              ]}
              onPress={onRetry}
            >
              <Text style={[styles.retryText, { color: colors.onDanger }]}>
                {retryLabel}
              </Text>
            </Pressable>
          ) : null}
          {onDismiss ? (
            <Pressable
              accessibilityRole="button"
              testID={`${testID}-dismiss`}
              style={[styles.dismissButton, { borderColor: colors.dangerBorder }]}
              onPress={onDismiss}
            >
              <Text style={[styles.dismissText, { color: colors.dangerText }]}>
                Dismiss
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 2,
    padding: 12,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  codePrefix: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 12,
    lineHeight: 20,
    ...TABULAR_NUMS,
  },
  message: {
    flex: 1,
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  retryButton: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  retryText: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 12,
    ...TABULAR_NUMS,
  },
  dismissButton: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  dismissText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    ...TABULAR_NUMS,
  },
});
