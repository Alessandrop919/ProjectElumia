// The workout in progress, above the dock: DESIGN_SYSTEM.md Section 9.2. Display only.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { formatDuration } from '@/features/workouts/units';
import { useMotion } from '@/ui/celestial/MacroOrbits';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { DOCK_SIZE } from '@/ui/shell/Dock';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const HEIGHT = 60;
const RING_SIZE = 34;
const RING_BOX = 36;
const RING_RADIUS = 15;
const RING_WIDTH = 2.4;
const CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
/** Above this font scale the number no longer fits in the ring; the line beside it says it too. */
const RING_NUMBER_MAX_SCALE = 1.3;

export interface ActiveWorkoutPillProps {
  name: string;
  setsDone: number;
  setsTotal: number;
  /** Seconds left in the rest; `0` when no rest is running. */
  restRemaining: number;
  /** Seconds the running rest started from. */
  restTotal: number;
  /** Seconds since the workout started. */
  elapsed: number;
  onPress: () => void;
  testID?: string;
}

const share = (part: number, whole: number) =>
  whole > 0 ? Math.min(Math.max(part / whole, 0), 1) : 0;

function Ring({ value, label }: { value: number; label: number | null }) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  const moving = useMotion(value, 'spring');
  const reduceMotion = useReducedMotion();
  const shown = reduceMotion ? value : moving;

  return (
    // The button says all of it in words.
    <View aria-hidden style={styles.ring}>
      <Svg
        width={RING_SIZE}
        height={RING_SIZE}
        viewBox={`${-RING_BOX / 2} ${-RING_BOX / 2} ${RING_BOX} ${RING_BOX}`}
      >
        <Circle r={RING_RADIUS} fill="none" stroke={derived.lineStrong} strokeWidth={RING_WIDTH} />
        {/* A round cap would leave a dot on an empty arc. */}
        {value > 0 ? (
          <Circle
            testID="active-workout-pill-arc"
            r={RING_RADIUS}
            fill="none"
            stroke={spectrum.effort}
            strokeWidth={RING_WIDTH}
            strokeLinecap="round"
            strokeDasharray={[CIRCUMFERENCE, CIRCUMFERENCE]}
            strokeDashoffset={CIRCUMFERENCE * (1 - shown)}
            transform="rotate(-90)"
          />
        ) : null}
      </Svg>
      {label === null ? null : (
        <View style={styles.ringCenter}>
          <Text testID="active-workout-pill-count" style={[TYPE_ROLES.micro, { color: palette.ink }]}>
            {label}
          </Text>
        </View>
      )}
    </View>
  );
}

export function ActiveWorkoutPill({
  name,
  setsDone,
  setsTotal,
  restRemaining,
  restTotal,
  elapsed,
  onPress,
  testID,
}: ActiveWorkoutPillProps) {
  const { palette, derived } = useTheme().firstLight;
  const { fontScale } = useWindowDimensions();
  const [pressed, setPressed] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();

  // A started second counts, so a running rest never reads as zero.
  const rest = Math.ceil(restRemaining);
  const resting = rest > 0;
  const time = formatDuration(resting ? rest : elapsed);
  const kind = resting ? 'rest' : 'elapsed';
  const sets = `${setsDone} of ${setsTotal} ${setsTotal === 1 ? 'set' : 'sets'}`;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${sets} done, ${time} ${kind}`}
      accessibilityHint="Returns to the workout"
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      {...focusProps}
      style={styles.pill}
    >
      <View
        style={[
          styles.surface,
          { backgroundColor: palette.sheet, borderColor: derived.lineStrong },
          focusVisible && focusRing(palette.ink),
        ]}
      >
        {/* Over the solid surface, so the screen does not show through while pressed. */}
        <View style={[styles.content, pressed && { backgroundColor: derived.pressed }]}>
          <Ring
            value={resting ? share(rest, restTotal) : share(setsDone, setsTotal)}
            label={resting || fontScale > RING_NUMBER_MAX_SCALE ? null : setsDone}
          />
          <View style={styles.text}>
            <Text numberOfLines={1} style={[TYPE_ROLES.label, { color: palette.ink }]}>
              {name}
            </Text>
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{sets}</Text>
          </View>
          {/* Never shrinks: the name gives way, the time stays whole. */}
          <View testID="active-workout-pill-clock" style={styles.clock}>
            <Text style={[TYPE_ROLES.value, { color: palette.ink }]}>{time}</Text>
            <Text style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}>{kind}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    width: '100%',
    maxWidth: DOCK_SIZE.maxWidth,
    alignSelf: 'center',
    borderRadius: RADIUS.pill,
    ...NO_OUTLINE,
  },
  surface: {
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.pill,
  },
  content: {
    minHeight: HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xl,
    borderRadius: RADIUS.pill,
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    flexShrink: 0,
  },
  ringCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  clock: {
    flexShrink: 0,
    alignItems: 'flex-end',
  },
});
