// Pure geometry of the celestial components (DESIGN_SYSTEM.md Section 8).
// `null` means "no value": a missing or non-positive target, or a number that is not finite.

type Maybe = number | null | undefined;

export type Point = { x: number; y: number };
/** Half axes of an orbit, centred on the planet. */
export type Orbit = { rx: number; ry: number };
export type SetVolumeInput = { weight: Maybe; reps: Maybe };
export type SetStarNode = Point & { group: number; set: number };
export type TrendNode = Point & { index: number };

/** From inside to outside: protein, carbohydrates, fat. */
export const MACRO_ORBITS = [
  { rx: 122, ry: 31 },
  { rx: 150, ry: 40 },
  { rx: 178, ry: 49 },
] as const satisfies readonly Orbit[];

const isFiniteNumber = (n: Maybe): n is number => typeof n === 'number' && Number.isFinite(n);
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Share of the target, not capped at 1 so the caller can say how much is over. */
export function targetShare(value: Maybe, target: Maybe): number | null {
  if (!isFiniteNumber(value) || !isFiniteNumber(target) || target <= 0) return null;
  const share = value / target;
  return Number.isFinite(share) ? Math.max(0, share) : null;
}

/** Lit face of a sphere centred on the origin: its area is `share` of the disc. */
export function litPath(share: Maybe, r: number): string {
  if (!isFiniteNumber(share) || share <= 0) return '';
  if (share >= 1) return `M0,${-r}A${r},${r} 0 1 1 0,${r}A${r},${r} 0 1 1 0,${-r}Z`;
  const rx = Math.abs(1 - 2 * share) * r;
  return `M0,${-r}A${r},${r} 0 0 1 0,${r}A${rx},${r} 0 0 ${share < 0.5 ? 0 : 1} 0,${-r}Z`;
}

/** Four-point star centred on the origin; `waist` is how thick its arms are. */
export function starPath(r: number, waist = 0.13): string {
  const w = r * waist;
  return `M0,${-r}Q${w},${-w} ${r},0Q${w},${w} 0,${r}Q${-w},${w} ${-r},0Q${-w},${-w} 0,${-r}Z`;
}

/** Turn of a macro moon: 0..100% covers only the front half, then it stays at the right end. */
export function moonTurn(share: Maybe): number | null {
  return isFiniteNumber(share) ? clamp01(share) / 2 : null;
}

/** `turn` is a fraction of a revolution: 0 left end, 0.25 front, 0.5 right end, 0.75 back. */
export function orbitPoint(turn: number, { rx, ry }: Orbit): Point | null {
  if (!Number.isFinite(turn)) return null;
  const angle = Math.PI - 2 * Math.PI * turn;
  return { x: rx * Math.cos(angle), y: ry * Math.sin(angle) };
}

export function orbitArc(from: number, to: number, orbit: Orbit): string {
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return '';
  const steps = Math.max(2, Math.ceil((to - from) * 72));
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const { x, y } = orbitPoint(from + ((to - from) * i) / steps, orbit)!;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  return `M${points.join('L')}`;
}

function setVolume({ weight, reps }: SetVolumeInput): number | null {
  if (!isFiniteNumber(weight) || !isFiniteNumber(reps) || weight < 0 || reps < 0) return null;
  const volume = weight * reps;
  return Number.isFinite(volume) ? volume : null;
}

/**
 * One node per set, left to right, with a wider gap between exercises. Height compares a set
 * only with the sets of its own exercise; equal or missing volumes sit at mid height.
 */
export function setStarLayout(
  groups: readonly (readonly SetVolumeInput[])[],
  width = 320,
  height = 72,
): SetStarNode[] {
  const padX = 14;
  const padY = 16;
  const gap = 0.7;
  const total = groups.reduce((count, sets) => count + sets.length, 0);
  const filled = groups.filter((sets) => sets.length > 0).length;
  const step = total > 1 ? (width - 2 * padX) / (total - 1 + gap * (filled - 1)) : 0;

  const nodes: SetStarNode[] = [];
  let x = total > 1 ? padX : width / 2;
  groups.forEach((sets, group) => {
    if (sets.length === 0) return;
    const volumes = sets.map(setVolume);
    const known = volumes.filter((v) => v !== null);
    const lo = Math.min(...known);
    const hi = Math.max(...known);
    volumes.forEach((volume, set) => {
      const level = volume === null || hi === lo ? 0.5 : (volume - lo) / (hi - lo);
      nodes.push({ x, y: height - padY - level * (height - 2 * padY), group, set });
      x += step;
    });
    x += gap * step;
  });
  return nodes;
}

/**
 * One point per session, oldest to newest. Sessions without a value are left out;
 * `index` is the position in `values`. The vertical range is widened by `margin` on both sides.
 */
export function trendLayout(
  values: readonly Maybe[],
  margin: number,
  width = 340,
  height = 132,
): TrendNode[] {
  const padX = 18;
  const padY = 22;
  const known = values.flatMap((value, index) => (isFiniteNumber(value) ? [{ value, index }] : []));
  const lo = Math.min(...known.map((p) => p.value)) - margin;
  const hi = Math.max(...known.map((p) => p.value)) + margin;
  return known.map(({ value, index }, i) => ({
    index,
    x: known.length === 1 ? width / 2 : padX + (i * (width - 2 * padX)) / (known.length - 1),
    // An empty range (equal values, no margin) sits at mid height.
    y: height - padY - (hi > lo ? (value - lo) / (hi - lo) : 0.5) * (height - 2 * padY),
  }));
}
