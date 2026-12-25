import { Easing, ReduceMotion, withSpring, withTiming } from 'react-native-reanimated';

// First Light motion (DESIGN_SYSTEM.md Section 6).
// `ReduceMotion.System` makes Reanimated jump to the final value when the system setting is on.
// shortcut: Reanimated reads that setting once at app start; subscribe to AccessibilityInfo if a
// change must apply without a restart.
const EASING = Easing.bezier(0.32, 0.72, 0, 1);

/** How much: planet, moons, counters, phases. */
export const SPRING = {
  stiffness: 100,
  damping: 18,
  mass: 1,
  reduceMotion: ReduceMotion.System,
} as const;

/** Which one: dock light, selections, sheets, a star lighting up. */
export const SELECTION_TIMING = {
  duration: 700,
  easing: EASING,
  reduceMotion: ReduceMotion.System,
} as const;

/** Touch: pressed and selected fills. */
export const TOUCH_TIMING = {
  duration: 260,
  easing: EASING,
  reduceMotion: ReduceMotion.System,
} as const;

/** Animation towards `toValue`, to assign to a shared value or to return from an animated style. */
export function moveTo(toValue: number, kind: 'spring' | 'selection' | 'touch') {
  'worklet';
  if (kind === 'spring') {
    return withSpring(toValue, SPRING);
  }
  return withTiming(toValue, kind === 'selection' ? SELECTION_TIMING : TOUCH_TIMING);
}
