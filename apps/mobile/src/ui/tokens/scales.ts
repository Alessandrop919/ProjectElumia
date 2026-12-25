// Space, shape, and layout: DESIGN_SYSTEM.md Section 5.
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 44,
} as const;

export const RADIUS = {
  control: 14,
  sheet: 22,
  card: 26,
  pill: 999,
} as const;

/** `sm` is drawn at 36 and still needs a `MIN_TOUCH_TARGET` touch area. */
export const CONTROL_HEIGHT = {
  sm: 36,
  md: 44,
  lg: 52,
} as const;

export const MIN_TOUCH_TARGET = 44;

export const LINE_WIDTH = 1;

export const BREAKPOINTS = {
  /** From this width: two columns and a vertical dock on the left. */
  wide: 960,
} as const;

export const SCREEN_MARGIN = {
  phone: 20,
  wide: 48,
} as const;

export const LAYOUT = {
  phoneMaxWidth: 560,
  wideMaxWidth: 1240,
  /** Main column to side column, from `BREAKPOINTS.wide`. */
  wideColumnRatio: 1.35,
} as const;
