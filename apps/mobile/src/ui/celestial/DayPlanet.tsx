// Day planet: DESIGN_SYSTEM.md Section 8.1. The lit area is the share of the calorie target.
import { memo, useEffect, useId, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedReaction,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from '@/features/theme/ThemeProvider';
import { litPath, targetShare } from '@/ui/celestial/geometry';
import { moveTo, SELECTION_TIMING } from '@/ui/motion';

const RADIUS = 88;
const HALO_RADIUS = 154;
const TILT = 'rotate(-17)';
/** The drawing box is `-200 -132 400 264`. */
const WIDTH = 400;
const HEIGHT = 264;
/** Room above and below it, so the halo and the ring are not clipped on native. */
const BLEED = 53;
const VIEW_BOX = `${-WIDTH / 2} ${-HEIGHT / 2 - BLEED} ${WIDTH} ${HEIGHT + 2 * BLEED}`;

const RING_SHARE = 0.9;
const RING_DURATION = 1400;
/** The ring ends at `1 + RING_GROWTH` planet radii. */
const RING_GROWTH = 1.1;

// Soft edge: offsets of the share, on the shadow side and on the lit side of the edge.
const OUTER_BANDS = [0.075, 0.06, 0.045, 0.03, 0.015];
const INNER_BANDS = [0.012, 0.024, 0.036, 0.05];
const OUTER_BAND_OPACITY = 0.16;
const INNER_BAND_OPACITY = 0.08;

const MERIDIANS = [18, 36, 54, 72];
const PARALLELS = [-60, -40, -20, 0, 20, 40, 60];
/** How far the north pole leans towards the viewer. */
const VIEW_TILT = 14;
const GRID_WIDTH = 0.6;
const LIMB_WIDTH = 0.8;
const RING_WIDTH = 2;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

const GRID_PATH = [
  `M0,${-RADIUS}V${RADIUS}`,
  ...MERIDIANS.map((angle) => {
    const rx = RADIUS * Math.sin(radians(angle));
    return `M0,${-RADIUS}A${rx},${RADIUS} 0 1 1 0,${RADIUS}A${rx},${RADIUS} 0 1 1 0,${-RADIUS}`;
  }),
  ...PARALLELS.map((angle) => {
    const rx = RADIUS * Math.cos(radians(angle));
    const y = RADIUS * Math.sin(radians(angle)) * Math.cos(radians(VIEW_TILT));
    const ry = rx * Math.sin(radians(VIEW_TILT));
    return `M${-rx},${y}A${rx},${ry} 0 0 0 ${rx},${y}`;
  }),
].join('');

const Graticule = memo(function Graticule({ stroke, testID }: { stroke: string; testID: string }) {
  return <Path testID={testID} d={GRID_PATH} fill="none" stroke={stroke} strokeWidth={GRID_WIDTH} />;
});

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** One ring that leaves the planet once. */
function TargetRing({ color }: { color: string }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(1, { ...SELECTION_TIMING, duration: RING_DURATION }));
  }, [progress]);
  const expanding = useAnimatedProps(() => ({
    r: RADIUS * (1 + RING_GROWTH * progress.value),
    opacity: 1 - progress.value,
  }));

  return (
    <AnimatedCircle
      testID="day-planet-ring"
      r={RADIUS}
      fill="none"
      stroke={color}
      strokeWidth={RING_WIDTH}
      animatedProps={expanding}
    />
  );
}

const format = (value: number) => value.toLocaleString('en-US');

/** The text equivalent of the drawing. */
function describe(calories: number | null | undefined, target: number | null | undefined) {
  if (typeof calories !== 'number' || !Number.isFinite(calories)) return 'No calorie data';
  const eaten = Math.round(Math.max(0, calories));
  const share = targetShare(calories, target);
  if (share === null) return `${format(eaten)} kilocalories, no calorie target`;
  const goal = Math.round(target as number);
  const base = `${format(eaten)} of ${format(goal)} kilocalories`;
  return eaten > goal
    ? `${base}, ${format(eaten - goal)} over target`
    : `${base}, ${Math.round(share * 100)} percent lit`;
}

export interface DayPlanetProps {
  /** Kilocalories of the day. */
  calories: number | null | undefined;
  /** Calorie target. Without a positive one the planet stays dark. */
  target: number | null | undefined;
  /** On the box that holds the drawing, which fills the width it is given. */
  testID?: string;
}

/** Give it a `key` per day, so that changing day is not taken for reaching the target. */
export function DayPlanet({ calories, target, testID }: DayPlanetProps) {
  const { palette, derived } = useTheme().firstLight;
  const id = useId().replace(/\W/g, '');
  const share = targetShare(calories, target);
  const fill = Math.min(1, share ?? 0);

  // The path is rebuilt in React on each frame: `litPath` is not a worklet, and one code path
  // then serves web and native.
  // shortcut: a render per frame while the spring runs; move to animated props if a phone
  // drops frames.
  const animated = useSharedValue(fill);
  const [shown, setShown] = useState(fill);
  useEffect(() => {
    animated.set(moveTo(fill, 'spring'));
  }, [animated, fill]);
  useAnimatedReaction(
    () => animated.value,
    (value) => scheduleOnRN(setShown, value),
  );

  // An unknown share (no data or no target yet) is not "below", so it never leads to the ring.
  const reduceMotion = useReducedMotion();
  const [previous, setPrevious] = useState(share);
  const [ring, setRing] = useState(0);
  if (share !== previous) {
    setPrevious(share);
    if (!reduceMotion && previous !== null && previous < RING_SHARE && (share ?? 0) >= RING_SHARE) {
      setRing(ring + 1);
    }
  }
  useEffect(() => {
    if (ring === 0) return;
    const timer = setTimeout(() => setRing(0), RING_DURATION);
    return () => clearTimeout(timer);
  }, [ring]);

  const lit = litPath(shown, RADIUS);
  // The bands narrow to nothing at new and full planet.
  const soft = Math.max(0, Math.min(1, shown * 8, (1 - shown) * 8));
  const litFill = `url(#${id}lit)`;

  return (
    <View testID={testID} style={styles.box}>
      <View
        accessible
        role="img"
        aria-label={describe(calories, target)}
        style={styles.drawing}
      >
        <Svg width="100%" height="100%" viewBox={VIEW_BOX}>
          <Defs>
            <RadialGradient id={`${id}lit`} cx="0.72" cy="0.34" r="0.85" fx="0.72" fy="0.34">
              <Stop offset="0" stopColor={palette.lit0} />
              <Stop offset="0.55" stopColor={palette.lit1} />
              <Stop offset="1" stopColor={palette.lit2} />
            </RadialGradient>
            <RadialGradient id={`${id}night`} cx="0.7" cy="0.3" r="0.95" fx="0.7" fy="0.3">
              <Stop offset="0" stopColor={palette.night0} />
              <Stop offset="1" stopColor={palette.night1} />
            </RadialGradient>
            <RadialGradient id={`${id}halo`} cx="0.5" cy="0.5" r="0.5" fx="0.5" fy="0.5">
              <Stop offset="0.5" stopColor={palette.halo} stopOpacity={0.5} />
              <Stop offset="0.66" stopColor={palette.halo} stopOpacity={0.15} />
              <Stop offset="1" stopColor={palette.halo} stopOpacity={0} />
            </RadialGradient>
            <ClipPath id={`${id}clip`}>
              <Path d={lit || 'M0,0'} />
            </ClipPath>
          </Defs>
          <G transform={TILT}>
            <Circle
              testID="day-planet-halo"
              cx={10 * (1 - shown)}
              r={HALO_RADIUS}
              fill={`url(#${id}halo)`}
              opacity={0.15 + 0.85 * Math.min(1, Math.max(0, shown))}
            />
            {/* Behind the planet: the back half of the orbits (TASK-0174). */}
            {ring > 0 && <TargetRing key={ring} color={palette.halo} />}
            <Circle testID="day-planet-night" r={RADIUS} fill={`url(#${id}night)`} />
            <Graticule testID="day-planet-grid-dim" stroke={derived.gridDim} />
            {lit !== '' && (
              <>
                {soft > 0 &&
                  OUTER_BANDS.map((offset) => (
                    <Path
                      key={offset}
                      d={litPath(Math.min(1, shown + offset * soft), RADIUS)}
                      fill={litFill}
                      opacity={OUTER_BAND_OPACITY}
                    />
                  ))}
                <Path testID="day-planet-lit" d={lit} fill={litFill} />
                {/* Even-odd of two lit paths leaves the crescent just inside the edge. */}
                {soft > 0 &&
                  INNER_BANDS.map((offset) => (
                    <Path
                      key={offset}
                      d={lit + litPath(shown - offset * soft, RADIUS)}
                      fill={palette.night0}
                      fillRule="evenodd"
                      opacity={INNER_BAND_OPACITY}
                    />
                  ))}
                <G clipPath={`url(#${id}clip)`}>
                  <Graticule testID="day-planet-grid-lit" stroke={derived.gridLit} />
                </G>
              </>
            )}
            <Circle r={RADIUS} fill="none" stroke={derived.rim} strokeWidth={LIMB_WIDTH} />
            {/* In front of the planet: the front half of the orbits (TASK-0174). */}
          </G>
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    aspectRatio: WIDTH / HEIGHT,
  },
  drawing: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: `${(-BLEED / HEIGHT) * 100}%`,
    bottom: `${(-BLEED / HEIGHT) * 100}%`,
    pointerEvents: 'none',
  },
});
