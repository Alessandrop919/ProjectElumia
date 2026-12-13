import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES } from '@/features/theme/tokens';

export interface ElumiaLogoProps {
  size?: number;
  showWordmark?: boolean;
  wordmarkSize?: number;
  accessibilityLabel?: string;
  testID?: string;
}

const STAR_CROSS_PATH =
  'M32 4 L36.5 27.5 L60 32 L36.5 36.5 L32 60 L27.5 36.5 L4 32 L27.5 27.5 Z';

export function ElumiaLogo({
  size = 32,
  showWordmark = true,
  wordmarkSize,
  accessibilityLabel = 'Elumia',
  testID = 'elumia-logo',
}: ElumiaLogoProps) {
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const resolvedWordmarkSize = wordmarkSize ?? Math.max(16, Math.round(size * 0.56));
  const wordmarkTracking = Math.round(resolvedWordmarkSize * 0.028 * 10) / 10;

  const markShadowStyle = isDark
    ? Platform.select({
        web: {
          filter: `drop-shadow(0 0 8px ${colors.brandAmberGlow})`,
        } as Record<string, unknown>,
        ios: {
          shadowColor: colors.brandAmber,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.35,
          shadowRadius: 8,
        },
        default: undefined,
      })
    : undefined;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={styles.container}
    >
      <View
        testID={`${testID}-mark`}
        style={[
          styles.markWrapper,
          { width: size, height: size },
          markShadowStyle,
        ]}
      >
        <Svg
          testID={`${testID}-svg`}
          width={size}
          height={size}
          viewBox="0 0 64 64"
        >
          <Line
            testID={`${testID}-spark-tl`}
            x1={18}
            y1={18}
            x2={24}
            y2={24}
            stroke={colors.brandAmber}
            strokeWidth={2.6}
            strokeLinecap="round"
            opacity={0.85}
          />
          <Line
            testID={`${testID}-spark-tr`}
            x1={46}
            y1={18}
            x2={40}
            y2={24}
            stroke={colors.brandAmber}
            strokeWidth={2.6}
            strokeLinecap="round"
            opacity={0.85}
          />
          <Line
            testID={`${testID}-spark-bl`}
            x1={18}
            y1={46}
            x2={24}
            y2={40}
            stroke={colors.brandAmber}
            strokeWidth={2.6}
            strokeLinecap="round"
            opacity={0.85}
          />
          <Line
            testID={`${testID}-spark-br`}
            x1={46}
            y1={46}
            x2={40}
            y2={40}
            stroke={colors.brandAmber}
            strokeWidth={2.6}
            strokeLinecap="round"
            opacity={0.85}
          />
          <Path testID={`${testID}-star`} d={STAR_CROSS_PATH} fill={colors.brandAmber} />
          <Rect
            testID={`${testID}-cutout`}
            x={28.5}
            y={28.5}
            width={7}
            height={7}
            fill={colors.void}
            transform="rotate(45 32 32)"
          />
          <Circle testID={`${testID}-core`} cx={32} cy={32} r={2.2} fill="#FFF8E7" />
        </Svg>
      </View>

      {showWordmark ? (
        <Text
          testID={`${testID}-wordmark`}
          style={[
            styles.wordmark,
            {
              color: colors.inkPrimary,
              fontSize: resolvedWordmarkSize,
              lineHeight: Math.round(resolvedWordmarkSize * 1.2),
              letterSpacing: wordmarkTracking,
            },
          ]}
        >
          Elumia
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  markWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    includeFontPadding: false,
  },
});
