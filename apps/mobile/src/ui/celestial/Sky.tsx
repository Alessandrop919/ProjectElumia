// Sky background: DESIGN_SYSTEM.md Section 2.1. It fills its parent, behind the content.
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { SKY_GRADIENT } from '@/ui/tokens';

const STAR_COUNT = 64;
const SEED = 7;

// The star field of the approved preview: a Park-Miller sequence, so it never changes.
let state = SEED;
const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
const STARS = Array.from({ length: STAR_COUNT }, () => {
  const x = random() * 100;
  const y = random() * 100;
  const brightness = random();
  return {
    x: `${x}%`,
    y: `${y}%`,
    r: brightness > 0.93 ? 1 : 0.5,
    opacity: 0.12 + brightness * brightness * 0.45,
  };
});

export function Sky({ testID }: { testID?: string }) {
  const { palette } = useTheme().firstLight;
  // Two skies on one page must not share a gradient id on web.
  const id = `${useId().replace(/\W/g, '')}sky`;

  return (
    <View testID={testID} style={styles.sky} aria-hidden>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            {SKY_GRADIENT.map((stop) => (
              <Stop key={stop.offset} offset={stop.offset} stopColor={palette[stop.color]} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
        {palette.scheme === 'dark' &&
          STARS.map((star, index) => (
            <Circle
              key={index}
              testID={`sky-star-${index}`}
              cx={star.x}
              cy={star.y}
              r={star.r}
              fill={palette.ink}
              opacity={star.opacity}
            />
          ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  sky: {
    ...StyleSheet.absoluteFill,
    pointerEvents: 'none',
  },
});
