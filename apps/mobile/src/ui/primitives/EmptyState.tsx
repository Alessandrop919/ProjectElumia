// Empty state with the orrery figure: DESIGN_SYSTEM.md Section 7.
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { LINE_WIDTH, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

// The drawing keeps the frame of the approved preview: 400 by 320, shown at 270 wide.
const FRAME = { width: 400, height: 320 };
const SIZE = { width: 270, height: 216 };
const STROKE_WIDTH = (LINE_WIDTH * FRAME.width) / SIZE.width;
const ORIGIN = { x: 200, y: 196 };
const SCALE = 1.75;
/** Ground circles are drawn at half height, which sets how much of a height is seen. */
const SQUASH = 0.5;
const RISE = Math.sqrt(1 - SQUASH * SQUASH);

/** A point of the model on screen, seen from an azimuth of 45 degrees. */
function project(x: number, y: number, z: number) {
  return {
    x: ORIGIN.x + SCALE * Math.SQRT1_2 * (x - y),
    y: ORIGIN.y + SCALE * (SQUASH * Math.SQRT1_2 * (x + y) - RISE * z),
  };
}

const point = ({ x, y }: { x: number; y: number }) => `${x.toFixed(2)} ${y.toFixed(2)}`;
const polygon = (...corners: [number, number, number][]) =>
  `M${corners.map((corner) => point(project(...corner))).join('L')}Z`;

/** Half of a level circle, from its left end to its right one. */
function halfRing(x: number, y: number, z: number, r: number, side: 'near' | 'far') {
  const c = project(x, y, z);
  const rx = SCALE * r;
  const ry = rx * SQUASH;
  const arc = `A${rx} ${ry} 0 0 ${side === 'far' ? 1 : 0}`;
  return `M${point({ x: c.x - rx, y: c.y })}${arc} ${point({ x: c.x + rx, y: c.y })}`;
}

/** The outline of an upright cylinder from height `z0` to `z1`. */
function cylinder(x: number, y: number, r: number, z0: number, z1: number) {
  const low = project(x, y, z0);
  const high = project(x, y, z1);
  const rx = SCALE * r;
  const arc = `A${rx} ${rx * SQUASH} 0 0 1`;
  return (
    `M${point({ x: high.x - rx, y: high.y })}${arc} ${point({ x: high.x + rx, y: high.y })}` +
    `L${point({ x: low.x + rx, y: low.y })}${arc} ${point({ x: low.x - rx, y: low.y })}Z`
  );
}

/** `edge` is a solid face, `line` an open mouth, and `crease` a quieter inner line. */
type Shape = { d: string; kind: 'edge' | 'line' | 'crease' };

/** A level arm from the post, ending in an open, empty cup. */
function arm(length: number, z: number, cup: number, degrees: number): Shape[] {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const half = 1.7;
  const at = (along: number, across: number, height: number): [number, number, number] => [
    cos * along - sin * across,
    sin * along + cos * across,
    height,
  ];
  // The side of the beam that faces the viewer.
  const near = cos - sin > 0 ? half : -half;
  const x = cos * length;
  const y = sin * length;
  const inner = cup - 1.8;

  return [
    {
      d: polygon(at(4, near, z), at(length, near, z), at(length, near, z + 3), at(4, near, z + 3)),
      kind: 'edge',
    },
    {
      d: polygon(
        at(4, -half, z + 3),
        at(length, -half, z + 3),
        at(length, half, z + 3),
        at(4, half, z + 3),
      ),
      kind: 'edge',
    },
    { d: cylinder(x, y, cup, z - 1, z + 9), kind: 'edge' },
    { d: halfRing(x, y, z + 9, inner, 'far') + halfRing(x, y, z + 9, inner, 'near'), kind: 'line' },
    { d: halfRing(x, y, z + 5, inner, 'far'), kind: 'crease' },
  ];
}

// Painted back to front: the two-step base, the arms behind the post, the post.
const BEHIND_SUN: Shape[] = [
  { d: cylinder(0, 0, 36, -9, -3), kind: 'edge' },
  { d: halfRing(0, 0, -3, 33.6, 'near'), kind: 'crease' },
  { d: cylinder(0, 0, 20, -3, 1), kind: 'edge' },
  { d: halfRing(0, 0, 1, 18.4, 'near'), kind: 'crease' },
  ...arm(34, 46, 7, -69),
  ...arm(56, 30, 8.5, 143),
  { d: cylinder(0, 0, 3.6, 1, 58), kind: 'edge' },
];
const SUN_CENTER = project(0, 0, 66.8);
/** In frame units, as in the preview. */
const SUN_RADIUS = 19;
const FRONT = arm(80, 14, 11, 18);

function Orrery({ testID }: { testID?: string }) {
  const { palette, derived } = useTheme().firstLight;
  const draw = ({ d, kind }: Shape) => (
    <Path
      key={d}
      d={d}
      // Faces are filled with the sky, so they hide the lines behind them.
      fill={kind === 'edge' ? palette.sky : 'none'}
      stroke={kind === 'crease' ? derived.lineStrong : palette.inkSecondary}
      strokeWidth={STROKE_WIDTH}
      strokeLinejoin="round"
    />
  );

  return (
    // The wrapper hides the drawing: react-native-svg does not map that on every platform.
    <View testID={testID} aria-hidden>
      <Svg {...SIZE} viewBox={`0 0 ${FRAME.width} ${FRAME.height}`}>
        {BEHIND_SUN.map(draw)}
        <Circle
          cx={SUN_CENTER.x}
          cy={SUN_CENTER.y}
          r={SUN_RADIUS}
          fill={palette.sky}
          stroke={palette.inkSecondary}
          strokeWidth={STROKE_WIDTH}
        />
        {FRONT.map(draw)}
      </Svg>
    </View>
  );
}

export interface EmptyStateProps {
  /** What is missing. */
  title: string;
  /** One sentence on how to add it. */
  description: string;
  action?: { label: string; onPress: () => void };
  testID?: string;
}

export function EmptyState({ title, description, action, testID }: EmptyStateProps) {
  const { palette } = useTheme().firstLight;

  return (
    <View testID={testID} style={styles.container}>
      <Orrery testID={testID && `${testID}-figure`} />
      <Text
        accessibilityRole="header"
        style={[TYPE_ROLES.heading, styles.text, { color: palette.ink }]}
      >
        {title}
      </Text>
      <Text style={[TYPE_ROLES.body, styles.text, { color: palette.inkSecondary }]}>
        {description}
      </Text>
      {action ? (
        <Button
          testID={testID && `${testID}-action`}
          label={action.label}
          onPress={action.onPress}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  text: {
    textAlign: 'center',
  },
  action: {
    marginTop: SPACING.sm,
  },
});
