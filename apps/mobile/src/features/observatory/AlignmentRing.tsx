import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export interface AlignmentRingProps {
  /** Weekly score from 0 to 100, or `null` when there is no score. */
  score: number | null;
  /** Change against the previous week in points, or `null` when either score is missing. */
  delta: number | null;
  size?: number;
  testID?: string;
}

function describeChange(delta: number | null): string {
  if (delta === null) {
    return 'No comparison with the previous week.';
  }
  if (delta === 0) {
    return 'Unchanged from the previous week.';
  }
  const points = Math.abs(delta) === 1 ? 'point' : 'points';
  return `${delta > 0 ? 'Up' : 'Down'} ${Math.abs(delta)} ${points} from the previous week.`;
}

export function AlignmentRing({
  score,
  delta,
  size = 96,
  testID = 'alignment-ring',
}: AlignmentRingProps) {
  const { colors } = useTheme();

  const strokeWidth = size / 12;
  const center = size / 2;
  const radius = center - strokeWidth / 2;
  const circumference = 2 * Math.PI * radius;
  const fontSize = Math.round(size * 0.28);
  const scoreSentence =
    score === null
      ? 'Weekly alignment score not available.'
      : `Weekly alignment score ${score} out of 100.`;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${scoreSentence} ${describeChange(delta)}`}
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={colors.hairline}
          strokeWidth={strokeWidth}
        />
        {score !== null && score > 0 ? (
          <Circle
            testID={`${testID}-progress`}
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={colors.brandAmber}
            strokeWidth={strokeWidth}
            strokeDasharray={[circumference, circumference]}
            strokeDashoffset={circumference * (1 - score / 100)}
            // Start the arc at 12 o'clock instead of 3 o'clock.
            transform={`rotate(-90 ${center} ${center})`}
          />
        ) : null}
      </Svg>
      <View style={styles.center}>
        <Text
          maxFontSizeMultiplier={1.5}
          style={[
            styles.score,
            {
              color: score === null ? colors.inkMuted : colors.inkPrimary,
              fontSize,
              lineHeight: Math.round(fontSize * 1.25),
            },
          ]}
        >
          {score ?? '—'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  score: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    ...TABULAR_NUMS,
  },
});
