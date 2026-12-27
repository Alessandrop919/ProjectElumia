// Geologica type roles: DESIGN_SYSTEM.md Section 4.
import type { TextStyle } from 'react-native';

import { BREAKPOINTS } from './scales';

/** One static file per weight, so roles set `fontFamily` and never `fontWeight`. */
export const GEOLOGICA = {
  extraLight: 'Geologica-ExtraLight',
  light: 'Geologica-Light',
  regular: 'Geologica-Regular',
  medium: 'Geologica-Medium',
} as const;

/** Cap for `maxFontSizeMultiplier`, only on `hero` and on `micro` in the dock. */
export const MAX_CAPPED_FONT_SCALE = 1.3;

/** `tracking` is the letter spacing in em. */
function role(
  fontFamily: string,
  fontSize: number,
  lineHeight: number,
  tracking = 0,
): TextStyle {
  return {
    fontFamily,
    fontSize,
    lineHeight,
    letterSpacing: fontSize * tracking,
    fontVariant: ['tabular-nums'],
  };
}

export const TYPE_ROLES = {
  hero: role(GEOLOGICA.extraLight, 80, 78, -0.045),
  display: role(GEOLOGICA.light, 34, 40, -0.03),
  title: role(GEOLOGICA.regular, 28, 33, -0.03),
  heading: role(GEOLOGICA.medium, 21, 27, -0.015),
  value: role(GEOLOGICA.regular, 19, 25),
  body: role(GEOLOGICA.regular, 16, 23),
  label: role(GEOLOGICA.medium, 16, 23),
  caption: role(GEOLOGICA.regular, 14, 20),
  micro: role(GEOLOGICA.regular, 13, 17),
} as const;

const HERO_WIDE = role(GEOLOGICA.extraLight, 112, 108, -0.045);

/** The `hero` role for a window width: larger from `BREAKPOINTS.wide`. */
export function heroRole(width: number): TextStyle {
  return width >= BREAKPOINTS.wide ? HERO_WIDE : TYPE_ROLES.hero;
}
