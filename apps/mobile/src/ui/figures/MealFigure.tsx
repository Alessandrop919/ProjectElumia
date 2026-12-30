// Static Hairline isometric figures for the four meals: DESIGN_SYSTEM.md Section 7.1.
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import {
  createProjection,
  type FigureShape,
  point,
  SQUASH,
  strokeWidthFor,
} from '@/ui/figures/projection';

export type MealFigureKind = 'breakfast' | 'lunch' | 'dinner' | 'snacks';
export type MealType = MealFigureKind;

const FRAME_SIZE = 120;
const SCALE = 1;
const p = createProjection({ origin: { x: 60, y: 78 }, scale: SCALE });

function circlePath(cx: number, cy: number, r: number): string {
  return (
    `M${point({ x: cx - r, y: cy })}` +
    `A${r} ${r} 0 1 0 ${point({ x: cx + r, y: cy })}` +
    `A${r} ${r} 0 1 0 ${point({ x: cx - r, y: cy })}Z`
  );
}

function domePath(x: number, y: number, z: number, r: number, height: number): string {
  const base = p.project(x, y, z);
  const peak = p.project(x, y, z + height);
  const rx = SCALE * r;
  const ryBase = rx * SQUASH;
  const ryDome = base.y - peak.y;
  return (
    `M${point({ x: base.x - rx, y: base.y })}` +
    `A${rx} ${ryDome} 0 0 1 ${point({ x: base.x + rx, y: base.y })}` +
    `A${rx} ${ryBase} 0 0 1 ${point({ x: base.x - rx, y: base.y })}Z`
  );
}

function buildBreakfast(): FigureShape[] {
  // Right-side handle points along (+1, -1) so it extends cleanly to screen right.
  const hTop = p.project(20 * Math.SQRT1_2, -20 * Math.SQRT1_2, 26);
  const hCtrl1 = p.project(33 * Math.SQRT1_2, -33 * Math.SQRT1_2, 27);
  const hCtrl2 = p.project(31 * Math.SQRT1_2, -31 * Math.SQRT1_2, 11);
  const hBot = p.project(16 * Math.SQRT1_2, -16 * Math.SQRT1_2, 11);

  const wisp1Start = p.project(-6, 2, 36);
  const wisp1C1 = p.project(-10, -2, 42);
  const wisp1C2 = p.project(-1, 3, 48);
  const wisp1End = p.project(-4, 0, 54);

  const wisp2Start = p.project(5, -3, 38);
  const wisp2C1 = p.project(2, -7, 45);
  const wisp2C2 = p.project(10, -1, 51);
  const wisp2End = p.project(7, -4, 57);

  return [
    // Saucer base and rim
    { d: p.frustum(0, 0, 20, 35, 0, 5), kind: 'edge' },
    { d: p.halfRing(0, 0, 5, 35, 'near'), kind: 'line' },
    { d: p.halfRing(0, 0, 3.2, 22, 'near'), kind: 'crease' },
    // Cup handle
    {
      d: `M${point(hTop)}C${point(hCtrl1)} ${point(hCtrl2)} ${point(hBot)}`,
      kind: 'line',
    },
    // Cup body (painted after saucer/handle base to occlude lines behind it)
    { d: p.frustum(0, 0, 13, 21, 4, 30), kind: 'edge' },
    { d: p.halfRing(0, 0, 30, 21, 'near'), kind: 'line' },
    { d: p.halfRing(0, 0, 26.5, 18.5, 'far'), kind: 'crease' },
    // Steam wisps
    {
      d: `M${point(wisp1Start)}C${point(wisp1C1)} ${point(wisp1C2)} ${point(wisp1End)}`,
      kind: 'crease',
    },
    {
      d: `M${point(wisp2Start)}C${point(wisp2C1)} ${point(wisp2C2)} ${point(wisp2End)}`,
      kind: 'crease',
    },
  ];
}

function buildLunch(): FigureShape[] {
  return [
    // Small side bowl (back-right, drawn first so the main plate sits cleanly in front)
    { d: p.frustum(16, -24, 9, 14, 0, 13), kind: 'edge' },
    { d: p.halfRing(16, -24, 13, 14, 'near'), kind: 'line' },
    { d: p.halfRing(16, -24, 10.5, 12, 'far'), kind: 'crease' },
    // Main round plate with raised rim and inner well crease
    { d: p.frustum(-4, 0, 16, 22, 0, 4), kind: 'edge' },
    { d: p.halfRing(-4, 0, 4, 22, 'near'), kind: 'line' },
    { d: p.ring(-4, 0, 2.6, 15.5), kind: 'crease' },
    // Fork on the left
    { d: p.line([-34, -2, 1], [-34, 22, 1]), kind: 'line' },
    { d: p.line([-36.5, -2, 1], [-31.5, -2, 1]), kind: 'line' },
    { d: p.line([-36.5, -8, 1], [-36.5, -2, 1]), kind: 'line' },
    { d: p.line([-34, -8, 1], [-34, -2, 1]), kind: 'line' },
    { d: p.line([-31.5, -8, 1], [-31.5, -2, 1]), kind: 'line' },
    // Knife on the right
    { d: p.line([24, 25, 1], [24, 11, 1]), kind: 'line' },
    { d: p.polygon([24, 11, 1], [24, -4, 1], [21.5, -1, 1], [21.5, 11, 1]), kind: 'edge' },
  ];
}

function buildDinner(): FigureShape[] {
  const glassRim = p.project(28, -16, 44);
  const glassBase = p.project(28, -16, 22);
  const glassRx = 9.5 * SCALE;
  const glassRy = glassRx * SQUASH;
  const glassBowlPath =
    `M${point({ x: glassRim.x - glassRx, y: glassRim.y })}` +
    `A${glassRx} ${glassRy} 0 0 1 ${point({ x: glassRim.x + glassRx, y: glassRim.y })}` +
    `Q${point({ x: glassRim.x + glassRx, y: glassBase.y })} ${point(glassBase)}` +
    `Q${point({ x: glassRim.x - glassRx, y: glassBase.y })} ${point({ x: glassRim.x - glassRx, y: glassRim.y })}Z`;

  return [
    // Tall stem glass (back-right)
    { d: p.cylinder(28, -16, 8, 0, 1.5), kind: 'edge' },
    { d: p.line([28, -16, 1.5], [28, -16, 22]), kind: 'line' },
    { d: glassBowlPath, kind: 'edge' },
    { d: p.halfRing(28, -16, 44, 9.5, 'near'), kind: 'line' },
    { d: p.halfRing(28, -16, 33, 8.2, 'far'), kind: 'crease' },
    // Serving plate
    { d: p.frustum(-10, 6, 22, 30, 0, 4), kind: 'edge' },
    { d: p.halfRing(-10, 6, 4, 30, 'near'), kind: 'line' },
    // Cloche dome lid and top knob
    { d: domePath(-10, 6, 4, 23, 24), kind: 'edge' },
    { d: p.halfRing(-10, 6, 6.2, 22.8, 'near'), kind: 'crease' },
    { d: p.cylinder(-10, 6, 3.5, 28, 31.5), kind: 'edge' },
    { d: p.halfRing(-10, 6, 31.5, 3.5, 'near'), kind: 'line' },
  ];
}

function buildSnacks(): FigureShape[] {
  const topC = p.project(0, 0, 25);
  const footC = p.project(0, 0, 7);
  const topRx = 28 * SCALE;
  const topRy = topRx * SQUASH;
  const footRx = 11 * SCALE;
  const footRy = footRx * SQUASH;

  const bowlBackPath =
    `M${point({ x: topC.x - topRx, y: topC.y })}` +
    `A${topRx} ${topRy} 0 0 1 ${point({ x: topC.x + topRx, y: topC.y })}` +
    `Q${point({ x: topC.x + topRx * 0.92, y: footC.y - 2 })} ${point({ x: footC.x + footRx, y: footC.y })}` +
    `A${footRx} ${footRy} 0 0 1 ${point({ x: footC.x - footRx, y: footC.y })}` +
    `Q${point({ x: topC.x - topRx * 0.92, y: footC.y - 2 })} ${point({ x: topC.x - topRx, y: topC.y })}Z`;

  // Drawn after the fruits so the front wall occludes their lower halves inside the bowl.
  const bowlFrontPath =
    `M${point({ x: topC.x - topRx, y: topC.y })}` +
    `A${topRx} ${topRy} 0 0 0 ${point({ x: topC.x + topRx, y: topC.y })}` +
    `Q${point({ x: topC.x + topRx * 0.92, y: footC.y - 2 })} ${point({ x: footC.x + footRx, y: footC.y })}` +
    `A${footRx} ${footRy} 0 0 1 ${point({ x: footC.x - footRx, y: footC.y })}` +
    `Q${point({ x: topC.x - topRx * 0.92, y: footC.y - 2 })} ${point({ x: topC.x - topRx, y: topC.y })}Z`;

  const fruit1 = p.project(-7, -3, 27);
  const fruit2 = p.project(8, 2, 24);
  const stemBase = { x: fruit1.x, y: fruit1.y - 10 };
  const stemTip = { x: fruit1.x + 3.5, y: fruit1.y - 15.5 };

  return [
    // Pedestal foot
    { d: p.frustum(0, 0, 15, 11, 0, 7), kind: 'edge' },
    { d: p.halfRing(0, 0, 2, 14, 'near'), kind: 'crease' },
    // Back bowl interior
    { d: bowlBackPath, kind: 'edge' },
    // Two small fruits/nuts nestled inside the bowl
    { d: circlePath(fruit1.x, fruit1.y, 10.5), kind: 'edge' },
    {
      d: `M${point(stemBase)}Q${point({ x: fruit1.x + 0.5, y: fruit1.y - 14 })} ${point(stemTip)}`,
      kind: 'line',
    },
    { d: circlePath(fruit2.x, fruit2.y, 9), kind: 'edge' },
    {
      d: `M${point({ x: fruit2.x - 2, y: fruit2.y - 4 })}A3 2 0 0 0 ${point({ x: fruit2.x + 2.5, y: fruit2.y - 4 })}`,
      kind: 'crease',
    },
    // Front bowl wall occluding the bottom of the fruits
    { d: bowlFrontPath, kind: 'edge' },
  ];
}

const MEAL_SHAPES: Record<MealFigureKind, readonly FigureShape[]> = {
  breakfast: buildBreakfast(),
  lunch: buildLunch(),
  dinner: buildDinner(),
  snacks: buildSnacks(),
};

export interface MealFigureProps {
  meal: MealFigureKind;
  size?: number;
  /** Pass only when the figure carries meaning on its own; without it the figure is decorative. */
  label?: string;
  testID?: string;
}

export function MealFigure({ meal, size = 48, label, testID }: MealFigureProps) {
  const { palette, derived } = useTheme().firstLight;
  const strokeWidth = strokeWidthFor(FRAME_SIZE, size);
  const hasLabel = Boolean(label);
  const shapes = MEAL_SHAPES[meal];

  return (
    // The wrapper carries the accessibility props, which react-native-svg does not map on every platform.
    <View
      testID={testID}
      accessible={hasLabel}
      role={hasLabel ? 'img' : undefined}
      aria-label={hasLabel ? label : undefined}
      aria-hidden={!hasLabel}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${FRAME_SIZE} ${FRAME_SIZE}`}>
        {shapes.map(({ d, kind }, index) => (
          <Path
            key={`${meal}-${index}`}
            d={d}
            // Faces are filled with the sky, so they hide the lines behind them.
            fill={kind === 'edge' ? palette.sky : 'none'}
            stroke={kind === 'crease' ? derived.lineStrong : palette.inkSecondary}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </Svg>
    </View>
  );
}
