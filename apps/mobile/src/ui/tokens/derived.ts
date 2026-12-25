// Colors computed from a palette: DESIGN_SYSTEM.md Section 2.3.
import type { Palette } from './palettes';

export interface DerivedColors {
  line: string;
  lineStrong: string;
  fill: string;
  pressed: string;
  skeleton: string;
  glass: string;
  rim: string;
  overlay: string;
  gridDim: string;
  gridLit: string;
  moonShade: string;
  moonOutline: string;
}

/** `#RRGGBB` plus an alpha in `0..1`, as an `rgba()` string. */
function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

export function deriveColors(palette: Palette): DerivedColors {
  const { scheme, ink, zenith, night1, lit0 } = palette;
  const isDark = scheme === 'dark';

  return {
    line: withAlpha(ink, 0.14),
    lineStrong: withAlpha(ink, 0.28),
    fill: withAlpha(ink, 0.06),
    pressed: withAlpha(ink, isDark ? 0.16 : 0.12),
    skeleton: withAlpha(ink, 0.16),
    glass: isDark ? withAlpha(ink, 0.043) : withAlpha('#FFFFFF', 0.55),
    rim: isDark ? withAlpha(ink, 0.2) : withAlpha('#FFFFFF', 0.8),
    overlay: isDark ? withAlpha('#030408', 0.72) : withAlpha(ink, 0.4),
    gridDim: isDark ? withAlpha(ink, 0.11) : withAlpha('#FFFFFF', 0.4),
    gridLit: isDark ? withAlpha('#3A2E1E', 0.2) : withAlpha('#8A6A4A', 0.18),
    moonShade: withAlpha(isDark ? zenith : ink, 0.42),
    moonOutline: isDark ? night1 : lit0,
  };
}
