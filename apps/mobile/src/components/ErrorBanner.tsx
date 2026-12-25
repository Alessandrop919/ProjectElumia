import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export { parseApiError, type ParsedApiError } from '@/lib/api-error';

export interface ErrorBannerProps {
  message: string | null | undefined;
  onRetry?: () => void;
  retryLabel?: string;
  onDismiss?: () => void;
  testID?: string;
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
