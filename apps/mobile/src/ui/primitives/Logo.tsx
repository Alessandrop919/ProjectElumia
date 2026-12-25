// Logo and wordmark: DESIGN_SYSTEM.md Section 9.3.
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { starPath } from '@/ui/celestial/geometry';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

// The star of the approved preview: radius 15 in a 32 by 32 frame.
const STAR_PATH = starPath(15, 0.14);

export interface LogoProps {
  /** Side of the star, in points. */
  size?: number;
  showWordmark?: boolean;
  testID?: string;
}

export function Logo({ size = 26, showWordmark = true, testID = 'elumia-logo' }: LogoProps) {
  const { palette } = useTheme().firstLight;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Elumia"
      style={styles.container}
    >
      <Svg width={size} height={size} viewBox="-16 -16 32 32">
        <Path testID={`${testID}-star`} d={STAR_PATH} fill={palette.ink} />
      </Svg>
      {showWordmark ? (
        <Text testID={`${testID}-wordmark`} style={[TYPE_ROLES.label, { color: palette.ink }]}>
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
    gap: SPACING.sm,
  },
});
