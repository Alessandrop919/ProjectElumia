// Static Hairline isometric figures for the eight muscle groups: DESIGN_SYSTEM.md Section 7.1.
import { HairlineFigure } from '@/ui/figures/HairlineFigure';
import {
  createProjection,
  type FigureShape,
  type Point2D,
  point,
  RISE,
  SQUASH,
} from '@/ui/figures/projection';

export type MuscleGroupFigureKind =
  | 'chest'
  | 'back'
  | 'legs'
  | 'shoulders'
  | 'arms'
  | 'core'
  | 'full_body'
  | 'cardio';

const SCALE = 1;
const p = createProjection({ origin: { x: 60, y: 82 }, scale: SCALE });

// Screen-space basis for circles in the yz plane (cylinders aligned with the x axis).
const U2: Point2D = { x: -SCALE * Math.SQRT1_2, y: SCALE * SQUASH * Math.SQRT1_2 };
const V2: Point2D = { x: 0, y: -SCALE * RISE };
// Silhouette tangent angles on a yz circle viewed from the isometric (+x, +y, +z) octant.
const X_CYL_T_NEG = Math.atan2(-RISE * Math.SQRT1_2, 0.5);
const X_CYL_T_POS = X_CYL_T_NEG + Math.PI;

function circlePointX(center: Point2D, r: number, t: number): Point2D {
  const c = Math.cos(t);
  const s = Math.sin(t);
  return {
    x: center.x + r * (c * U2.x + s * V2.x),
    y: center.y + r * (c * U2.y + s * V2.y),
  };
}

function circleTangentX(r: number, t: number): Point2D {
  const c = Math.cos(t);
  const s = Math.sin(t);
  return {
    x: r * (-s * U2.x + c * V2.x),
    y: r * (-s * U2.y + c * V2.y),
  };
}

function arcSegmentsX(center: Point2D, r: number, tStart: number, tEnd: number): string {
  const total = tEnd - tStart;
  const steps = Math.max(1, Math.ceil(Math.abs(total) / (Math.PI / 2)));
  const dt = total / steps;
  const alpha = (4 / 3) * Math.tan(dt / 4);
  let out = '';

  for (let i = 0; i < steps; i++) {
    const a = tStart + i * dt;
    const b = a + dt;
    const p0 = circlePointX(center, r, a);
    const p3 = circlePointX(center, r, b);
    const d0 = circleTangentX(r, a);
    const d3 = circleTangentX(r, b);
    const p1 = { x: p0.x + alpha * d0.x, y: p0.y + alpha * d0.y };
    const p2 = { x: p3.x - alpha * d3.x, y: p3.y - alpha * d3.y };
    out += `C${point(p1)} ${point(p2)} ${point(p3)}`;
  }

  return out;
}

function circleX(x: number, y: number, z: number, r: number): string {
  const c = p.project(x, y, z);
  return `M${point(circlePointX(c, r, 0))}${arcSegmentsX(c, r, 0, Math.PI * 2)}Z`;
}

/** Solid cylinder aligned with the x axis from `x0` (far) to `x1` (near), `x0 < x1`. */
function cylinderX(
  x0: number,
  x1: number,
  y: number,
  z: number,
  r: number,
  includeFrontCap = true,
): FigureShape[] {
  const back = p.project(x0, y, z);
  const front = p.project(x1, y, z);
  const body =
    `M${point(circlePointX(back, r, X_CYL_T_NEG))}` +
    arcSegmentsX(back, r, X_CYL_T_NEG, X_CYL_T_POS) +
    `L${point(circlePointX(front, r, X_CYL_T_POS))}` +
    arcSegmentsX(front, r, X_CYL_T_POS, X_CYL_T_NEG + Math.PI * 2) +
    'Z';

  if (!includeFrontCap) {
    return [{ d: body, kind: 'edge' }];
  }
  return [
    { d: body, kind: 'edge' },
    { d: circleX(x1, y, z, r), kind: 'edge' },
  ];
}

function buildChest(): FigureShape[] {
  // Weight bench: rear stabilizer foot & far upright rack post behind the padded bench, then
  // the flat padded bench, front leg, and near upright rack post in front.
  return [
    // Rear stabilizer foot
    ...p.box(-28, -15, 0, -24, 15, 3),
    // Far upright rack post + J-hook catch
    ...p.box(-28, -14, 3, -24, -10, 48),
    { d: p.line([-24, -12, 44], [-19, -12, 44], [-19, -12, 47]), kind: 'line' },
    // Under-bench spine and front T-leg
    ...p.box(22, -12, 0, 26, 12, 3),
    ...p.box(22, -2, 3, 26, 2, 17),
    ...p.box(-24, -2, 14, 22, 2, 17),
    // Flat padded bench top
    ...p.box(-33, -9, 17, 34, 9, 23),
    // Cushion seam crease
    { d: p.line([-30, 0, 23], [31, 0, 23]), kind: 'crease' },
    // Near upright rack post + J-hook catch
    ...p.box(-28, 10, 3, -24, 14, 48),
    { d: p.line([-24, 12, 44], [-19, 12, 44], [-19, 12, 47]), kind: 'line' },
  ];
}

function buildBack(): FigureShape[] {
  // Pull-up bar: tall portal frame with T-feet, rear stabilizer rail, corner braces, and overhead bar.
  return [
    // Far T-foot, rear stabilizer rail, and far upright
    ...p.box(-28, -15, 0, -24, 15, 3),
    ...p.box(-24, -15, 0, 24, -12, 3),
    ...p.box(-28, -2, 3, -24, 2, 61),
    // Near T-foot and upright (drawn before the overhead bar so no seam crosses the top bar)
    ...p.box(24, -15, 0, 28, 15, 3),
    ...p.box(24, -2, 3, 28, 2, 61),
    // Overhead bar across the portal
    ...p.box(-30, -2, 61, 30, 2, 65),
    // Diagonal corner braces and grip knurl creases
    { d: p.line([-24, 0, 50], [-14, 0, 61]), kind: 'line' },
    { d: p.line([24, 0, 50], [14, 0, 61]), kind: 'line' },
    { d: p.line([-12, 0, 65], [-5, 0, 65]), kind: 'crease' },
    { d: p.line([5, 0, 65], [12, 0, 65]), kind: 'crease' },
  ];
}

function buildLegs(): FigureShape[] {
  // Squat rack with loaded barbell resting across the twin uprights.
  return [
    // Far base runner & rear stabilizer
    ...p.box(-26, -14, 0, -22, 18, 3),
    ...p.box(-22, -14, 0, 22, -11, 3),
    // Far upright & safety spotter arm
    ...p.box(-26, -6, 3, -22, -2, 56),
    ...p.box(-26, -2, 23, -22, 14, 26),
    // Near base runner, upright & safety spotter arm (drawn before the barbell at y = +4)
    ...p.box(22, -14, 0, 26, 18, 3),
    ...p.box(22, -6, 3, 26, -2, 56),
    ...p.box(22, -2, 23, 26, 14, 26),
    // Far barbell sleeve & plate (behind the shaft)
    ...cylinderX(-42, -37, 4, 41, 2.5, false),
    ...cylinderX(-37, -32, 4, 41, 11.5),
    // Barbell shaft across the rack
    ...cylinderX(-32, 28, 4, 41, 2.2, false),
    // J-hook rests cradling the barbell
    { d: p.line([-24, -2, 39], [-24, 6, 39], [-24, 6, 43]), kind: 'line' },
    { d: p.line([24, -2, 39], [24, 6, 39], [24, 6, 43]), kind: 'line' },
    // Near barbell plate & sleeve tip
    ...cylinderX(28, 33, 4, 41, 11.5),
    { d: circleX(33, 4, 41, 4.5), kind: 'crease' },
    ...cylinderX(33, 38, 4, 41, 2.5),
  ];
}

function buildShoulders(): FigureShape[] {
  // Kettlebell: arched cast handle emerging from a flat-bottomed round bell.
  const baseCenter = p.project(0, 0, 0);
  const bellCenter = p.project(0, 0, 19);
  const baseRx = 14 * SCALE;
  const baseRy = baseRx * SQUASH;
  const dy = baseCenter.y - bellCenter.y;
  const bellR = Math.hypot(baseRx, dy);

  const bellPath =
    `M${point({ x: baseCenter.x - baseRx, y: baseCenter.y })}` +
    `A${bellR} ${bellR} 0 1 1 ${point({ x: baseCenter.x + baseRx, y: baseCenter.y })}` +
    `A${baseRx} ${baseRy} 0 0 1 ${point({ x: baseCenter.x - baseRx, y: baseCenter.y })}Z`;

  const hornLeftOuter = { x: bellCenter.x - 16, y: bellCenter.y - 14 };
  const hornRightOuter = { x: bellCenter.x + 16, y: bellCenter.y - 14 };
  const hornRightInner = { x: bellCenter.x + 10.5, y: bellCenter.y - 14 };
  const hornLeftInner = { x: bellCenter.x - 10.5, y: bellCenter.y - 14 };

  const handlePath =
    `M${point(hornLeftOuter)}` +
    `C${point({ x: bellCenter.x - 18, y: bellCenter.y - 38 })} ` +
    `${point({ x: bellCenter.x + 18, y: bellCenter.y - 38 })} ` +
    `${point(hornRightOuter)}` +
    `L${point(hornRightInner)}` +
    `C${point({ x: bellCenter.x + 11.5, y: bellCenter.y - 30.5 })} ` +
    `${point({ x: bellCenter.x - 11.5, y: bellCenter.y - 30.5 })} ` +
    `${point(hornLeftInner)}Z`;

  return [
    { d: handlePath, kind: 'edge' },
    { d: bellPath, kind: 'edge' },
    { d: p.halfRing(0, 0, 17, 21.5, 'near'), kind: 'crease' },
  ];
}

function buildArms(): FigureShape[] {
  // Dumbbell: paired weight plates on either side of a central grip bar.
  return [
    // Back-left outer & inner plates
    ...cylinderX(-32, -25, 0, 16, 16),
    ...cylinderX(-24, -17, 0, 16, 14),
    // Central grip bar
    ...cylinderX(-17, 17, 0, 16, 3.4, false),
    { d: p.line([-6, 0, 19.4], [6, 0, 19.4]), kind: 'crease' },
    // Front-right inner & outer plates
    ...cylinderX(17, 24, 0, 16, 14),
    ...cylinderX(25, 32, 0, 16, 16),
    // Hub detail on front plate
    { d: circleX(32, 0, 16, 5.5), kind: 'crease' },
  ];
}

function buildCore(): FigureShape[] {
  // Ab wheel: central rolling wheel with twin side handles along its axle.
  return [
    // Far handle
    ...cylinderX(-36, -5, 0, 21, 3.2, false),
    // Central wheel
    ...cylinderX(-5, 5, 0, 21, 21),
    { d: circleX(5, 0, 21, 13), kind: 'crease' },
    { d: circleX(5, 0, 21, 5), kind: 'crease' },
    // Near handle
    ...cylinderX(5, 36, 0, 21, 3.2),
    { d: p.line([14, 0, 24.2], [28, 0, 24.2]), kind: 'crease' },
  ];
}

function buildFullBody(): FigureShape[] {
  // Loaded Olympic barbell: long shaft with three stacked plates and sleeves at each end.
  return [
    // Far sleeve tip & three stacked plates
    ...cylinderX(-49, -45, 0, 18, 2.8, false),
    ...cylinderX(-45, -41, 0, 18, 14),
    ...cylinderX(-40, -36, 0, 18, 18),
    ...cylinderX(-35, -31, 0, 18, 18),
    // Long Olympic shaft
    ...cylinderX(-31, 31, 0, 18, 2.2, false),
    { d: p.line([-12, 0, 20.2], [12, 0, 20.2]), kind: 'crease' },
    // Near three stacked plates & sleeve tip
    ...cylinderX(31, 35, 0, 18, 18),
    ...cylinderX(36, 40, 0, 18, 18),
    ...cylinderX(41, 45, 0, 18, 14),
    { d: circleX(45, 0, 18, 5.5), kind: 'crease' },
    ...cylinderX(45, 49, 0, 18, 2.8),
  ];
}

function buildCardio(): FigureShape[] {
  // Treadmill deck: inclined running deck with belt inset, side stanchions, handrails, and console.
  const deckRightFace = p.polygon(
    [-32, 14, 4],
    [34, 14, 0],
    [34, 14, 5],
    [-32, 14, 9],
  );
  const deckFrontFace = p.polygon(
    [34, -14, 0],
    [34, 14, 0],
    [34, 14, 5],
    [34, -14, 5],
  );
  const deckTopFace = p.polygon(
    [-32, -14, 9],
    [34, -14, 5],
    [34, 14, 5],
    [-32, 14, 9],
  );
  const beltInset = p.polygon(
    [-25, -10, 8.6],
    [29, -10, 5.3],
    [29, 10, 5.3],
    [-25, 10, 8.6],
  );

  return [
    // Far upright stanchion & handrail (drawn before the deck/console)
    {
      d: p.polygon([-23, -14, 8], [-27, -14, 8], [-32, -14, 44], [-28, -14, 44]),
      kind: 'edge',
    },
    { d: p.line([-29, -14, 42], [-13, -14, 36]), kind: 'line' },
    // Inclined running deck & belt track
    { d: deckRightFace, kind: 'edge' },
    { d: deckFrontFace, kind: 'edge' },
    { d: deckTopFace, kind: 'edge' },
    { d: beltInset, kind: 'crease' },
    // Console head
    ...p.box(-34, -15, 44, -27, 15, 53),
    { d: p.line([-27, -9, 50], [-27, 9, 50]), kind: 'crease' },
    { d: p.line([-27, -9, 47], [-27, 9, 47]), kind: 'crease' },
    // Near upright stanchion & handrail
    {
      d: p.polygon([-23, 14, 8], [-27, 14, 8], [-32, 14, 44], [-28, 14, 44]),
      kind: 'edge',
    },
    { d: p.line([-29, 14, 42], [-13, 14, 36]), kind: 'line' },
  ];
}

const MUSCLE_SHAPES: Record<MuscleGroupFigureKind, readonly FigureShape[]> = {
  chest: buildChest(),
  back: buildBack(),
  legs: buildLegs(),
  shoulders: buildShoulders(),
  arms: buildArms(),
  core: buildCore(),
  full_body: buildFullBody(),
  cardio: buildCardio(),
};

export interface MuscleFigureProps {
  group: MuscleGroupFigureKind;
  size?: number;
  /** Pass only when the figure carries meaning on its own; without it the figure is decorative. */
  label?: string;
  testID?: string;
}

export function MuscleFigure({ group, size = 48, label, testID }: MuscleFigureProps) {
  return <HairlineFigure shapes={MUSCLE_SHAPES[group]} size={size} label={label} testID={testID} />;
}
