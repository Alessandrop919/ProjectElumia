// Static Hairline isometric figures for empty states and photoless foods: DESIGN_SYSTEM.md Section 7 & 7.1.
import { HairlineFigure } from '@/ui/figures/HairlineFigure';
import {
  createProjection,
  type FigureShape,
  point,
} from '@/ui/figures/projection';

export type EmptyFigureKind = 'horizon' | 'logbook' | 'workouts' | 'foods' | 'meals';

export interface EmptyFigureProps {
  kind?: EmptyFigureKind;
  size?: number;
  /** Pass only when the figure carries meaning on its own; without it the figure is decorative. */
  label?: string;
  testID?: string;
}

const FRAME_WIDTH = 400;
const FRAME_HEIGHT = 320;
const SCALE = 3.2;
const p = createProjection({ origin: { x: 200, y: 188 }, scale: SCALE });

function buildHorizon(): FigureShape[] {
  // Four-point Elumia star centered above the stepped plinth (DESIGN_SYSTEM.md Section 7).
  const starCenter = p.project(0, 0, 29);
  const starR = 25;
  const w = starR * 0.14;
  const c = starCenter;
  const starD =
    `M${point({ x: c.x, y: c.y - starR })}` +
    `Q${point({ x: c.x + w, y: c.y - w })} ${point({ x: c.x + starR, y: c.y })}` +
    `Q${point({ x: c.x + w, y: c.y + w })} ${point({ x: c.x, y: c.y + starR })}` +
    `Q${point({ x: c.x - w, y: c.y + w })} ${point({ x: c.x - starR, y: c.y })}` +
    `Q${point({ x: c.x - w, y: c.y - w })} ${point({ x: c.x, y: c.y - starR })}Z`;

  // Keep star centered above the plinth using a clean four-point star outline.
  return [
    // Flat orbital ring (radius 34) surrounding the plinth
    { d: p.ring(0, 0, 0, 34), kind: 'line' },
    { d: p.ring(0, 0, 0, 31), kind: 'crease' },
    // Low stepped circular plinth (outer radius 24, recessed inner ring 14)
    { d: p.cylinder(0, 0, 24, 0, 4.5), kind: 'edge' },
    { d: p.halfRing(0, 0, 4.5, 24, 'near'), kind: 'line' },
    { d: p.cylinder(0, 0, 19, 4.5, 7.5), kind: 'edge' },
    { d: p.halfRing(0, 0, 7.5, 19, 'near'), kind: 'line' },
    { d: p.ring(0, 0, 7.5, 14), kind: 'crease' },
    { d: p.halfRing(0, 0, 6.2, 13.5, 'far'), kind: 'crease' },
    // Centered four-point Elumia star hovering above the plinth
    { d: starD, kind: 'edge' },
  ];
}

function buildLogbook(): FigureShape[] {
  const ruledLines: FigureShape[] = [];
  for (const y of [-16, -8, 0, 8, 16]) {
    ruledLines.push(
      { d: p.line([-29, y, 5.2], [-7, y, 5.4]), kind: 'crease' },
      { d: p.line([7, y, 5.4], [29, y, 5.2]), kind: 'crease' },
    );
  }

  return [
    // Hardcover base lying flat
    ...p.box(-36, -26, 0, 36, 26, 2),
    // Left open page block & arched surface
    {
      d: p.polygon(
        [-34, 24, 2],
        [-8, 24, 2],
        [0, 24, 2],
        [0, 24, 3.6],
        [-8, 24, 5.6],
        [-34, 24, 5],
      ),
      kind: 'edge',
    },
    {
      d: p.polygon(
        [-34, -24, 5],
        [-8, -24, 5.6],
        [0, -24, 3.6],
        [0, 24, 3.6],
        [-8, 24, 5.6],
        [-34, 24, 5],
      ),
      kind: 'edge',
    },
    // Right open page block & arched surface
    {
      d: p.polygon(
        [0, 24, 2],
        [8, 24, 2],
        [34, 24, 2],
        [34, 24, 5],
        [8, 24, 5.6],
        [0, 24, 3.6],
      ),
      kind: 'edge',
    },
    {
      d: p.polygon([34, -24, 2], [34, 24, 2], [34, 24, 5], [34, -24, 5]),
      kind: 'edge',
    },
    {
      d: p.polygon(
        [0, -24, 3.6],
        [8, -24, 5.6],
        [34, -24, 5],
        [34, 24, 5],
        [8, 24, 5.6],
        [0, 24, 3.6],
      ),
      kind: 'edge',
    },
    // Page-stack edge creases
    { d: p.line([-34, 24, 3.5], [-8, 24, 3.8], [0, 24, 2.8]), kind: 'crease' },
    { d: p.line([0, 24, 2.8], [8, 24, 3.8], [34, 24, 3.5]), kind: 'crease' },
    // Spine crease & quiet ruled lines across both blank pages
    { d: p.line([0, -24, 3.6], [0, 24, 3.6]), kind: 'line' },
    ...ruledLines,
  ];
}

function buildWorkouts(): FigureShape[] {
  const barZ = 12;

  return [
    // Flat rectangular gym mat with stitched inner border
    ...p.box(-38, -24, 0, 38, 24, 1),
    {
      d: p.polygon([-34, -20, 1], [34, -20, 1], [34, 20, 1], [-34, 20, 1]),
      kind: 'crease',
    },
    // Far sleeve & stacked plates resting on the mat
    ...p.cylinderX(-33, -30, 0, barZ, 1.8, false),
    ...p.cylinderX(-30, -27.5, 0, barZ, 8.5),
    ...p.cylinderX(-27, -24, 0, barZ, 11),
    // Barbell shaft
    ...p.cylinderX(-24, 24, 0, barZ, 1.4, false),
    { d: p.line([-8, 0, barZ + 1.4], [8, 0, barZ + 1.4]), kind: 'crease' },
    // Near stacked plates & sleeve
    ...p.cylinderX(24, 27, 0, barZ, 11),
    ...p.cylinderX(27.5, 30, 0, barZ, 8.5),
    { d: p.circleX(30, 0, barZ, 3.4), kind: 'crease' },
    ...p.cylinderX(30, 33, 0, barZ, 1.8),
  ];
}

function buildFoods(): FigureShape[] {
  return [
    // Clean empty round plate centered in the frame so it scales down crisply in FoodThumb
    { d: p.frustum(0, 3, 25, 37, 0, 6), kind: 'edge' },
    { d: p.halfRing(0, 3, 6, 37, 'near'), kind: 'line' },
    // Concentric rim creases
    { d: p.ring(0, 3, 5.2, 32), kind: 'crease' },
    { d: p.ring(0, 3, 3.8, 23.5), kind: 'crease' },
  ];
}

function buildMeals(): FigureShape[] {
  return [
    // Flat rectangular placemat with stitched border
    ...p.box(-40, -25, 0, 40, 25, 0.8),
    {
      d: p.polygon([-37, -22, 0.8], [37, -22, 0.8], [37, 22, 0.8], [-37, 22, 0.8]),
      kind: 'crease',
    },
    // Water glass at top-right
    { d: p.frustum(30, -16, 5.5, 6.8, 0.8, 17), kind: 'edge' },
    { d: p.halfRing(30, -16, 17, 6.8, 'near'), kind: 'line' },
    { d: p.halfRing(30, -16, 12, 6.3, 'far'), kind: 'crease' },
    // Center empty plate
    { d: p.frustum(0, 2, 13, 18, 0.8, 3.8), kind: 'edge' },
    { d: p.halfRing(0, 2, 3.8, 18, 'near'), kind: 'line' },
    { d: p.ring(0, 2, 2.8, 12.5), kind: 'crease' },
    // Fork on the left
    { d: p.line([-23, 2, 1.2], [-23, 16, 1.2]), kind: 'line' },
    { d: p.line([-25.2, 2, 1.2], [-20.8, 2, 1.2]), kind: 'line' },
    { d: p.line([-25.2, -6, 1.2], [-25.2, 2, 1.2]), kind: 'line' },
    { d: p.line([-23, -6, 1.2], [-23, 2, 1.2]), kind: 'line' },
    { d: p.line([-20.8, -6, 1.2], [-20.8, 2, 1.2]), kind: 'line' },
    // Knife on the right
    { d: p.line([22, 16, 1.2], [22, 5, 1.2]), kind: 'line' },
    { d: p.polygon([22, 5, 1.2], [22, -6, 1.2], [19.8, -3, 1.2], [19.8, 5, 1.2]), kind: 'edge' },
  ];
}

const EMPTY_SHAPES: Record<EmptyFigureKind, readonly FigureShape[]> = {
  horizon: buildHorizon(),
  logbook: buildLogbook(),
  workouts: buildWorkouts(),
  foods: buildFoods(),
  meals: buildMeals(),
};

export function EmptyFigure({
  kind = 'horizon',
  size = 270,
  label,
  testID,
}: EmptyFigureProps) {
  return (
    <HairlineFigure
      shapes={EMPTY_SHAPES[kind]}
      size={size}
      frameWidth={FRAME_WIDTH}
      frameHeight={FRAME_HEIGHT}
      label={label}
      testID={testID}
    />
  );
}
