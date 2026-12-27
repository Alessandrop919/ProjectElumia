// Macro orbits around the day planet: DESIGN_SYSTEM.md Section 8.2. `DayPlanet` places the parts:
// the back half behind the planet, the front half before it, the touch targets above the drawing.
import { useEffect, useState } from 'react';
import { type GestureResponderEvent, Platform, Pressable, StyleSheet } from 'react-native';
import { useAnimatedReaction, useSharedValue } from 'react-native-reanimated';
import { Circle, G, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from '@/features/theme/ThemeProvider';
import {
  litPath,
  MACRO_ORBITS,
  moonTurn,
  orbitArc,
  orbitPoint,
  type Point,
  targetShare,
} from '@/ui/celestial/geometry';
import { moveTo } from '@/ui/motion';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { MIN_TOUCH_TARGET, RADIUS } from '@/ui/tokens';

/** The drawing box of the planet, centred on it, and the tilt of the whole drawing. */
export const DRAWING = { width: 400, height: 264, tilt: -17 } as const;

const MOON_RADIUS = 6.5;
/** In drawing units; the target is also never smaller than `MIN_TOUCH_TARGET`. */
const TOUCH_RADIUS = 22;
const AURA_RADIUS = 13;
const AURA_OPACITY = 0.16;
const OUTLINE_WIDTH = 1.5;
const SHADE_SHARE = 0.3;
const TRACK_WIDTH = 0.8;
const RUN_WIDTH = 1.8;
const SELECTED_RUN_WIDTH = 3.2;
const DIMMED_OPACITY = 0.28;

/** From the inner orbit to the outer one, in the order of `MACRO_ORBITS`. */
const MACROS = [
  { key: 'protein', name: 'Protein' },
  { key: 'carbs', name: 'Carbs' },
  { key: 'fat', name: 'Fat' },
] as const;

const FRONT_TRACKS = MACRO_ORBITS.map((orbit) => orbitArc(0, 0.5, orbit));
const BACK_TRACKS = MACRO_ORBITS.map((orbit) => orbitArc(0.5, 1, orbit));

export type MacroKey = (typeof MACROS)[number]['key'];

export interface MacroAmount {
  /** Grams of the day. */
  value: number | null | undefined;
  /** Gram target. Without a positive one there is no moon. */
  target: number | null | undefined;
}

export interface MacroData {
  values: Record<MacroKey, MacroAmount>;
  /** The other two orbits are dimmed. */
  selected: MacroKey | null;
  /** Gets `null` when the selected macro is pressed again. */
  onSelect: (next: MacroKey | null) => void;
}

/** `target`, reached with the motion of `kind`, as a number that React can draw. */
export function useMotion(target: number, kind: 'spring' | 'selection') {
  // The value goes through React on each frame: the paths are not built by worklets, and one code
  // path then serves web and native.
  // shortcut: a render per frame while the motion runs; move to animated props if a phone drops
  // frames.
  const animated = useSharedValue(target);
  const [shown, setShown] = useState(target);
  useEffect(() => {
    animated.set(moveTo(target, kind));
  }, [animated, target, kind]);
  useAnimatedReaction(
    () => animated.value,
    (value) => scheduleOnRN(setShown, value),
  );
  return shown;
}

/** Where the moon goes, `0..0.5`, or `null` without a value or a target. */
const turnOf = (amount: MacroAmount | undefined) =>
  moonTurn(targetShare(amount?.value, amount?.target));

function useOrbit(data: MacroData | undefined, key: MacroKey) {
  const turn = turnOf(data?.values[key]);
  const shown = useMotion(turn ?? 0, 'spring');
  const selected = data?.selected === key;
  const opacity = useMotion(data?.selected && !selected ? DIMMED_OPACITY : 1, 'selection');
  return {
    key,
    selected,
    opacity,
    // The spring may overshoot; the moon never leaves the front half.
    turn: turn === null ? null : Math.min(0.5, Math.max(0, shown)),
  };
}

export type Orbits = ReturnType<typeof useOrbit>[];

export function useMacroOrbits(data: MacroData | undefined): Orbits | null {
  const orbits = [useOrbit(data, 'protein'), useOrbit(data, 'carbs'), useOrbit(data, 'fat')];
  return data ? orbits : null;
}

/** The moon is always on the front half, so the back half is only the tracks. */
export function MacroHalf({ half, orbits }: { half: 'back' | 'front'; orbits: Orbits }) {
  const { derived, spectrum } = useTheme().firstLight;

  return orbits.map(({ key, selected, opacity, turn }, index) => {
    const color = spectrum[key];
    const run = half === 'front' && turn !== null ? orbitArc(0, turn, MACRO_ORBITS[index]) : '';
    const moon = half === 'front' && turn !== null ? orbitPoint(turn, MACRO_ORBITS[index]) : null;

    return (
      <G key={key} testID={`macro-${half}-${key}`} opacity={opacity}>
        <Path
          d={(half === 'front' ? FRONT_TRACKS : BACK_TRACKS)[index]}
          fill="none"
          stroke={derived.lineStrong}
          strokeWidth={TRACK_WIDTH}
        />
        {run !== '' && (
          <Path
            testID={`macro-run-${key}`}
            d={run}
            fill="none"
            stroke={color}
            strokeWidth={selected ? SELECTED_RUN_WIDTH : RUN_WIDTH}
            strokeLinecap="round"
          />
        )}
        {moon && (
          <G testID={`macro-moon-${key}`} transform={`translate(${moon.x}, ${moon.y})`}>
            <Circle r={AURA_RADIUS} fill={color} opacity={AURA_OPACITY} />
            <Circle
              r={MOON_RADIUS}
              fill={color}
              stroke={derived.moonOutline}
              strokeWidth={OUTLINE_WIDTH}
            />
            <Path
              d={litPath(SHADE_SHARE, MOON_RADIUS)}
              fill={derived.moonShade}
              transform="scale(-1, 1)"
            />
          </G>
        )}
      </G>
    );
  });
}

const grams = (value: number) => Math.round(value).toLocaleString('en-US');

/** The text equivalent of one orbit. */
function describe(name: string, { value, target }: MacroAmount) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return `${name}, no data`;
  const eaten = Math.round(Math.max(0, value));
  if (targetShare(value, target) === null) return `${name}, ${grams(eaten)} grams, no target`;
  const goal = Math.round(target as number);
  const base = `${name}, ${grams(eaten)} of ${grams(goal)} grams`;
  return eaten > goal ? `${base}, ${grams(eaten - goal)} over target` : base;
}

/** Centre of a moon after the tilt, in drawing units from the middle of the box. */
function centerOf(turn: number, index: number): Point {
  const { x, y } = orbitPoint(turn, MACRO_ORBITS[index])!;
  const angle = (DRAWING.tilt * Math.PI) / 180;
  return {
    x: x * Math.cos(angle) - y * Math.sin(angle),
    y: x * Math.sin(angle) + y * Math.cos(angle),
  };
}

/** The same point, as percentages of the drawing box. */
const place = ({ x, y }: Point) =>
  ({
    left: `${50 + (x / DRAWING.width) * 100}%`,
    top: `${50 + (y / DRAWING.height) * 100}%`,
  }) as const;

/**
 * Index of the moon nearest to the press, because touch areas overlap. A press with no point
 * inside its target, as from a keyboard or a screen reader, stays with the target's own macro.
 */
function pressedIndex(
  event: GestureResponderEvent,
  own: number,
  centers: Point[],
  boxWidth: number,
) {
  // Native gives `locationX`; a click on the web gives `offsetX`, with `detail` 0 without a pointer.
  const press = event.nativeEvent as {
    locationX?: number;
    locationY?: number;
    offsetX?: number;
    offsetY?: number;
    detail?: number;
  };
  const x = press.locationX ?? press.offsetX;
  const y = press.locationY ?? press.offsetY;
  const scale = boxWidth / DRAWING.width;
  const size = Math.max(MIN_TOUCH_TARGET, 2 * TOUCH_RADIUS * scale);
  const inside = (n: number | undefined): n is number => n !== undefined && n >= 0 && n <= size;
  if (scale <= 0 || press.detail === 0 || !inside(x) || !inside(y)) return own;

  const point = {
    x: centers[own].x + (x - size / 2) / scale,
    y: centers[own].y + (y - size / 2) / scale,
  };
  const distances = centers.map((center) => Math.hypot(center.x - point.x, center.y - point.y));
  return distances.indexOf(Math.min(...distances));
}

function MoonButton({
  testID,
  label,
  selected,
  position,
  onPress,
}: {
  testID: string;
  label: string;
  selected: boolean;
  position: ReturnType<typeof place>;
  onPress: (event: GestureResponderEvent) => void;
}) {
  const { palette } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      // A toggle button on the web; native has no "pressed" state.
      {...(Platform.OS === 'web' ? { 'aria-pressed': selected } : { 'aria-selected': selected })}
      onPress={onPress}
      {...focusProps}
      style={[styles.target, position, focusVisible && focusRing(palette.ink)]}
    />
  );
}

/**
 * One button per macro, on its moon. Without a moon it sits at the start of the orbit, so the
 * macro can still be reached.
 */
export function MacroTargets({
  values,
  selected,
  onSelect,
  boxWidth,
}: MacroData & { boxWidth: number }) {
  const centers = MACROS.map(({ key }, index) => centerOf(turnOf(values[key]) ?? 0, index));
  const press = (event: GestureResponderEvent, own: number) => {
    const { key } = MACROS[pressedIndex(event, own, centers, boxWidth)];
    onSelect(selected === key ? null : key);
  };

  return MACROS.map(({ key, name }, index) => (
    <MoonButton
      key={key}
      testID={`macro-target-${key}`}
      label={describe(name, values[key])}
      selected={selected === key}
      position={place(centers[index])}
      onPress={(event) => press(event, index)}
    />
  ));
}

const styles = StyleSheet.create({
  target: {
    position: 'absolute',
    width: `${((2 * TOUCH_RADIUS) / DRAWING.width) * 100}%`,
    aspectRatio: 1,
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
    borderRadius: RADIUS.pill,
    ...NO_OUTLINE,
  },
});
