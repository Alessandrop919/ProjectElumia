// Set stars: DESIGN_SYSTEM.md Section 8.3. One node per set; a completed set becomes a star.
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { type SetStarNode, setStarLayout, starPath } from '@/ui/celestial/geometry';
import { useMotion } from '@/ui/celestial/MacroOrbits';

const WIDTH = 320;
const HEIGHT = 72;
/** Room around the drawing, so a star is not clipped while it lights up. */
const BLEED = 10;
const VIEW_BOX = `${-BLEED} ${-BLEED} ${WIDTH + 2 * BLEED} ${HEIGHT + 2 * BLEED}`;

const STAR_PATH = starPath(8);
const AURA_RADIUS = 9;
const AURA_OPACITY = 0.16;
/** A star that lights up shrinks from this scale to 1. */
const IGNITE_SCALE = 2.6;
const OPEN_RADIUS = 3;
const OPEN_WIDTH = 1.2;
const CURRENT_RADIUS = 4.5;
const CURRENT_WIDTH = 2;
const SOLID_WIDTH = 1.1;
const DOTTED_WIDTH = 1;
const DOTS = '1 4';

export interface SetStar {
  /** Keeps a star with its set when sets are added or removed. */
  id?: string;
  /** Without weight and repetitions, as in cardio, the node sits at mid height. */
  weight?: number | null;
  reps?: number | null;
  done: boolean;
}

export interface SetStarsProps {
  /** One list of sets for each exercise, in workout order. */
  groups: readonly (readonly SetStar[])[];
  /** Zero-based position of the set in progress. */
  current?: { group: number; set: number } | null;
  /** On the box that holds the drawing, which fills the width it is given. */
  testID?: string;
}

function Node({ node, done, current }: { node: SetStarNode; done: boolean; current: boolean }) {
  const { palette, spectrum } = useTheme().firstLight;
  // It starts at its first value, so only a later change to done animates.
  const shown = useMotion(done ? 1 : 0, 'selection');
  const reduceMotion = useReducedMotion();
  const light = reduceMotion ? 1 : shown;
  const id = `${node.group}-${node.set}`;
  const place = `translate(${node.x}, ${node.y})`;

  if (!done) {
    return (
      <Circle
        testID={`set-star-open-${id}`}
        transform={place}
        r={current ? CURRENT_RADIUS : OPEN_RADIUS}
        fill={palette.sky}
        stroke={current ? spectrum.effort : palette.inkSecondary}
        strokeWidth={current ? CURRENT_WIDTH : OPEN_WIDTH}
      />
    );
  }

  return (
    <G
      testID={`set-star-lit-${id}`}
      transform={`${place} scale(${IGNITE_SCALE - (IGNITE_SCALE - 1) * light})`}
      opacity={light}
    >
      <Circle r={AURA_RADIUS} fill={palette.ink} opacity={AURA_OPACITY} />
      <Path d={STAR_PATH} fill={palette.ink} />
    </G>
  );
}

export function SetStars({ groups, current, testID }: SetStarsProps) {
  const { palette, derived } = useTheme().firstLight;
  const nodes = useMemo(
    () =>
      setStarLayout(
        groups.map((sets) => sets.map(({ weight, reps }) => ({ weight, reps }))),
        WIDTH,
        HEIGHT,
      ),
    [groups],
  );
  const setOf = ({ group, set }: SetStarNode) => groups[group][set];
  const done = nodes.filter((node) => setOf(node).done).length;

  return (
    <View
      testID={testID}
      accessible
      role="img"
      aria-label={`${done} of ${nodes.length} ${nodes.length === 1 ? 'set' : 'sets'} done`}
      style={styles.box}
    >
      <View style={styles.drawing}>
        <Svg width="100%" height="100%" viewBox={VIEW_BOX}>
          {nodes.slice(1).map((to, index) => {
            const from = nodes[index];
            if (from.group !== to.group) return null;
            const solid = setOf(from).done && setOf(to).done;
            return (
              <Line
                key={`${to.group}-${to.set}`}
                testID={`set-star-link-${to.group}-${to.set}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={solid ? palette.ink : derived.lineStrong}
                strokeWidth={solid ? SOLID_WIDTH : DOTTED_WIDTH}
                strokeDasharray={solid ? undefined : DOTS}
                strokeLinecap="round"
              />
            );
          })}
          {nodes.map((node) => (
            <Node
              key={setOf(node).id ?? `${node.group}-${node.set}`}
              node={node}
              done={setOf(node).done}
              current={current?.group === node.group && current.set === node.set}
            />
          ))}
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    aspectRatio: WIDTH / HEIGHT,
  },
  drawing: {
    position: 'absolute',
    left: `${(-BLEED / WIDTH) * 100}%`,
    right: `${(-BLEED / WIDTH) * 100}%`,
    top: `${(-BLEED / HEIGHT) * 100}%`,
    bottom: `${(-BLEED / HEIGHT) * 100}%`,
    pointerEvents: 'none',
  },
});
