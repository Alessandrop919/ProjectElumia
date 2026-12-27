// Moon phase: DESIGN_SYSTEM.md Section 8.5. The lit area is the daily score out of 100, except for
// the decorative crescent of `Sign in` (Section 1).
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { litPath, targetShare } from '@/ui/celestial/geometry';
import { DRAWING, useMotion } from '@/ui/celestial/MacroOrbits';

const SIZE = 38;
const VIEW_BOX = '-20 -20 40 40';
const RADIUS = 16;
const RIM_WIDTH = 0.9;
const TODAY_RADIUS = 19.2;
const TODAY_WIDTH = 1;
/** The dashes of a day that is still to come. */
const DASHES = '1.5 3';

export interface MoonPhaseProps {
  /** Alignment score of the day, `0..100`. Without one the moon is only an outline. */
  score: number | null | undefined;
  /** `today` adds an outer ring; a `future` day is a dashed outline, whatever its score. */
  day?: 'past' | 'today' | 'future';
  /** Side of the drawing, in points. */
  size?: number;
  /** Carries no value, so screen readers skip it. */
  decorative?: boolean;
  testID?: string;
}

/** The text equivalent of the drawing. */
function describe(score: number | null, day: MoonPhaseProps['day']) {
  if (day === 'future') return 'Not here yet';
  const text = score === null ? 'no score' : `score ${score} out of 100`;
  return day === 'today' ? `Today, ${text}` : text[0].toUpperCase() + text.slice(1);
}

export function MoonPhase({
  score,
  day = 'past',
  size = SIZE,
  decorative = false,
  testID,
}: MoonPhaseProps) {
  const { palette, derived } = useTheme().firstLight;
  const future = day === 'future';
  // Out of range stops at new or full moon; a score that is not a number is no score.
  const share = future ? null : targetShare(score, 100);
  const value = share === null ? null : Math.round(Math.min(1, share) * 100);
  const shown = useMotion((value ?? 0) / 100, 'spring');
  const lit = value === null ? '' : litPath(shown, RADIUS);

  return (
    <View
      testID={testID}
      {...(decorative
        ? { 'aria-hidden': true }
        : { accessible: true, role: 'img' as const, 'aria-label': describe(value, day) })}
    >
      <Svg width={size} height={size} viewBox={VIEW_BOX}>
        {value !== null && <Circle testID="moon-night" r={RADIUS} fill={palette.night1} />}
        {lit !== '' && (
          <Path testID="moon-lit" d={lit} fill={palette.lit1} transform={`rotate(${DRAWING.tilt})`} />
        )}
        <Circle
          testID="moon-rim"
          r={RADIUS}
          fill="none"
          // Without a score the outline is the only mark of the day, so it takes the stronger color.
          stroke={value === null ? palette.controlBorder : derived.lineStrong}
          // The line keeps its width at any size.
          strokeWidth={(RIM_WIDTH * SIZE) / size}
          strokeDasharray={future ? DASHES : undefined}
        />
        {day === 'today' && (
          <Circle
            testID="moon-today"
            r={TODAY_RADIUS}
            fill="none"
            stroke={palette.ink}
            strokeWidth={(TODAY_WIDTH * SIZE) / size}
          />
        )}
      </Svg>
    </View>
  );
}
