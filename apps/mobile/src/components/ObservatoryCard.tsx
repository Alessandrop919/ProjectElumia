import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export interface ObservatoryCardProps {
  code?: string;
  telemetry?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  testID?: string;
  style?: ViewStyle;
  bodyStyle?: ViewStyle;
}

export function ObservatoryCard({
  code,
  telemetry,
  headerRight,
  children,
  testID,
  style,
  bodyStyle,
}: ObservatoryCardProps) {
  const { colors } = useTheme();
  const hasHeader = Boolean(code || telemetry || headerRight);

  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: colors.recessed,
          borderColor: colors.hairline,
        },
        style,
      ]}
    >
      <Text
        aria-hidden
        importantForAccessibility="no"
        testID={testID ? `${testID}-corner-tl` : undefined}
        style={[styles.cornerMark, styles.cornerTopLeft, { color: colors.brandAmber }]}
      >
        +
      </Text>

      {hasHeader ? (
        <View
          testID={testID ? `${testID}-header` : undefined}
          style={[
            styles.headerBar,
            {
              backgroundColor: colors.surface,
              borderBottomColor: colors.hairline,
            },
          ]}
        >
          {code ? (
            <Text
              testID={testID ? `${testID}-code` : undefined}
              style={[styles.codeText, { color: colors.inkSecondary }]}
              numberOfLines={1}
            >
              {code}
            </Text>
          ) : (
            <View />
          )}

          {headerRight ? (
            headerRight
          ) : telemetry ? (
            <Text
              testID={testID ? `${testID}-telemetry` : undefined}
              style={[styles.telemetryText, { color: colors.inkMuted }]}
              numberOfLines={1}
            >
              {telemetry}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View testID={testID ? `${testID}-body` : undefined} style={[styles.body, bodyStyle]}>
        {children}
      </View>

      <Text
        aria-hidden
        importantForAccessibility="no"
        testID={testID ? `${testID}-corner-br` : undefined}
        style={[styles.cornerMark, styles.cornerBottomRight, { color: colors.brandAmber }]}
      >
        +
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    borderWidth: 1,
    borderRadius: 2,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  codeText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.7,
    flexShrink: 1,
    ...TABULAR_NUMS,
  },
  telemetryText: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
    ...TABULAR_NUMS,
  },
  body: {
    padding: 16,
    gap: 12,
  },
  cornerMark: {
    position: 'absolute',
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 12,
    lineHeight: 12,
    zIndex: 2,
    includeFontPadding: false,
  },
  cornerTopLeft: {
    top: -7,
    left: -4,
  },
  cornerBottomRight: {
    bottom: -7,
    right: -4,
  },
});
