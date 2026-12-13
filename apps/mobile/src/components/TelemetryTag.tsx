import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export type TelemetryTagTone = 'amber' | 'accent' | 'secondary' | 'muted' | 'warn' | 'danger';

export interface TelemetryTagProps {
  label?: string;
  value: string;
  tone?: TelemetryTagTone;
  testID?: string;
  style?: ViewStyle;
}

export function TelemetryTag({
  label,
  value,
  tone = 'amber',
  testID,
  style,
}: TelemetryTagProps) {
  const { colors } = useTheme();

  const dotColor =
    tone === 'amber'
      ? colors.brandAmber
      : tone === 'accent'
        ? colors.accentPrimary
        : tone === 'secondary'
          ? colors.accentSecondary
          : tone === 'warn'
            ? colors.warn
            : tone === 'danger'
              ? colors.danger
              : colors.inkMuted;

  const textColor = tone === 'danger' ? colors.dangerText : colors.inkPrimary;
  const formattedText = label ? `[${label}: ${value}]` : `[${value}]`;

  return (
    <View
      testID={testID}
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: tone === 'danger' ? colors.dangerBorder : colors.hairline,
        },
        style,
      ]}
    >
      <View
        testID={testID ? `${testID}-dot` : undefined}
        style={[styles.starDot, { backgroundColor: dotColor }]}
      />
      <Text
        testID={testID ? `${testID}-text` : undefined}
        style={[styles.text, { color: textColor }]}
      >
        {formattedText}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  starDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
});
