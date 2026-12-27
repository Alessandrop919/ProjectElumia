// Exercise trend: DESIGN_SYSTEM.md Section 8.4. One point per session; a record is a star.
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { starPath, trendLayout, type TrendNode } from '@/ui/celestial/geometry';
import { useMotion } from '@/ui/celestial/MacroOrbits';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const WIDTH = 340;
const HEIGHT = 132;
const GUIDE_TOP = 6;
const GUIDE_BOTTOM = HEIGHT - 4;
const LINE = 1.1;
const DOT_RADIUS = 3.2;
const SELECTED_DOT_RADIUS = 5;
const STAR_PATH = starPath(10);
const SELECTED_STAR_PATH = starPath(13);
const AURA_RADIUS = 11;
const AURA_OPACITY = 0.16;
/** A drag selects once it moves this far sideways, and gives way to scrolling this far up or down. */
const DRAG_SLOP = 10;

export interface TrendPoint {
  /** Keeps the selection on its session when the points change. */
  id: string;
  /** Places the point; a session without a value is left out. */
  value: number | null;
  /** The value as it reads, such as "72.5" or "25:00". */
  text: string;
  /** Such as "kg"; empty for a duration. */
  unit: string;
  /** Ready to show, such as "12 Dec". */
  date: string;
  /** The rest of the set, such as "6 reps". */
  detail?: string;
  /** A personal record. */
  record?: boolean;
}

export interface ExerciseTrendProps {
  /** Oldest to newest. */
  points: readonly TrendPoint[];
  /** Added below the lowest and above the highest value, in the unit of `value`. */
  margin: number;
  /** Accessible name of the chart, such as "Bench press, best set per session". */
  label: string;
  emptyMessage?: string;
  /** On the outer box; the parts add `-value`, `-date`, `-chart`, and `-empty`. */
  testID?: string;
}

const RECORD = 'personal record';

export function ExerciseTrend({
  points,
  margin,
  label,
  emptyMessage = 'No sessions yet',
  testID,
}: ExerciseTrendProps) {
  const { palette } = useTheme().firstLight;
  // `null` follows the newest session.
  const [picked, setPicked] = useState<string | null>(null);
  const nodes = useMemo(
    () =>
      trendLayout(
        points.map((point) => point.value),
        margin,
        WIDTH,
        HEIGHT,
      ),
    [points, margin],
  );

  if (nodes.length === 0) {
    return (
      <View testID={testID}>
        <View testID={testID && `${testID}-empty`} style={styles.empty}>
          <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>{emptyMessage}</Text>
        </View>
      </View>
    );
  }

  const found = nodes.findIndex((node) => points[node.index].id === picked);
  const selected = found < 0 ? nodes.length - 1 : found;
  const point = points[nodes[selected].index];
  const record = point.record ? RECORD : undefined;
  // A duration has no unit, so no space either.
  const amount = [point.text, point.unit].filter(Boolean).join(' ');

  return (
    <View testID={testID} style={styles.box}>
      <View style={styles.reading}>
        <Text testID={testID && `${testID}-value`} style={[TYPE_ROLES.display, { color: palette.ink }]}>
          {point.text}
          {point.unit ? (
            <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>{` ${point.unit}`}</Text>
          ) : null}
        </Text>
        <Text
          testID={testID && `${testID}-date`}
          style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
        >
          {[point.date, point.detail, record].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Chart
        points={points}
        nodes={nodes}
        selected={selected}
        label={label}
        valueText={[point.date, amount, point.detail, record].filter(Boolean).join(', ')}
        onSelect={(index) => setPicked(points[nodes[index].index].id)}
        testID={testID && `${testID}-chart`}
      />
    </View>
  );
}

interface ChartProps {
  points: readonly TrendPoint[];
  nodes: TrendNode[];
  /** Position in `nodes`. */
  selected: number;
  label: string;
  valueText: string;
  onSelect: (index: number) => void;
  testID?: string;
}

type KeyEvent = {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  preventDefault: () => void;
};

const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
};

function Chart({ points, nodes, selected, label, valueText, onSelect, testID }: ChartProps) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const [width, setWidth] = useState(0);
  const reduceMotion = useReducedMotion();
  const target = nodes[selected].x;
  const shown = useMotion(target, 'selection');
  const guideX = reduceMotion ? target : shown;

  const selectAt = (x: number) => {
    if (width <= 0) return;
    const at = (x / width) * WIDTH;
    onSelect(
      nodes.reduce(
        (best, node, i) => (Math.abs(node.x - at) < Math.abs(nodes[best].x - at) ? i : best),
        0,
      ),
    );
  };
  const step = (by: number) =>
    onSelect(Math.min(nodes.length - 1, Math.max(0, selected + by)));

  // Only a sideways drag activates, so a vertical one is left to the page.
  const drag = usePanGesture({
    testID: testID && `${testID}-drag`,
    runOnJS: true,
    activeOffsetX: [-DRAG_SLOP, DRAG_SLOP],
    failOffsetY: [-DRAG_SLOP, DRAG_SLOP],
    // `pan-y` keeps the page scrolling from a touch on the chart in a mobile browser. Each gesture
    // needs it: updating a gesture drops the `touchAction` set by the detector.
    // @ts-expect-error: read at run time, but left out of the public config type.
    touchAction: 'pan-y',
    onActivate: (event) => selectAt(event.x),
    onUpdate: (event) => selectAt(event.x),
  });
  const tap = useTapGesture({
    testID: testID && `${testID}-tap`,
    runOnJS: true,
    maxDistance: DRAG_SLOP,
    // @ts-expect-error: as above.
    touchAction: 'pan-y',
    onActivate: (event) => selectAt(event.x),
  });
  const gesture = useCompetingGestures(drag, tap);

  // shortcut: a screen reader swipe does not reach a custom slider in a mobile browser, use a native
  // range input if mobile web becomes a supported target.
  // `object`: React Native types `onKeyDown` differently from the DOM.
  const adjustable: object =
    Platform.OS === 'web'
      ? ({
          role: 'slider',
          tabIndex: 0,
          'aria-valuemin': 0,
          'aria-valuemax': nodes.length - 1,
          'aria-valuenow': selected,
          'aria-valuetext': valueText,
          onKeyDown: (event: KeyEvent) => {
            const by = KEY_STEPS[event.key];
            // With a modifier the key belongs to the browser: Alt+Left goes back.
            if (by && !event.altKey && !event.ctrlKey && !event.metaKey) {
              // Keeps the browser from scrolling the page.
              event.preventDefault();
              step(by);
            }
          },
        } as const)
      : ({
          accessibilityRole: 'adjustable',
          accessibilityValue: { text: valueText },
          accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }],
          onAccessibilityAction: ({ nativeEvent }: { nativeEvent: { actionName: string } }) => {
            if (nativeEvent.actionName === 'increment') {
              step(1);
            } else if (nativeEvent.actionName === 'decrement') {
              step(-1);
            }
          },
        } as const);

  return (
    <GestureDetector gesture={gesture} touchAction="pan-y">
      <View
        {...adjustable}
        {...focusProps}
        testID={testID}
        accessible
        accessibilityLabel={label}
        collapsable={false}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={[styles.chart, focusVisible ? focusRing(palette.ink) : NO_OUTLINE]}
      >
        <View style={styles.drawing}>
          <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
            <Line
              testID="trend-guide"
              x1={guideX}
              x2={guideX}
              y1={GUIDE_TOP}
              y2={GUIDE_BOTTOM}
              stroke={derived.lineStrong}
              strokeWidth={1}
            />
            {nodes.slice(1).map((to, i) => (
              <Line
                key={points[to.index].id}
                testID={`trend-link-${points[to.index].id}`}
                x1={nodes[i].x}
                y1={nodes[i].y}
                x2={to.x}
                y2={to.y}
                stroke={palette.ink}
                strokeWidth={LINE}
                strokeLinecap="round"
              />
            ))}
            {nodes.map((node, i) => {
              const { id, record } = points[node.index];
              const place = `translate(${node.x}, ${node.y})`;
              return record ? (
                <G key={id} transform={place}>
                  <Circle r={AURA_RADIUS} fill={palette.ink} opacity={AURA_OPACITY} />
                  <Path
                    testID={`trend-star-${id}`}
                    d={i === selected ? SELECTED_STAR_PATH : STAR_PATH}
                    fill={palette.ink}
                  />
                </G>
              ) : (
                <Circle
                  key={id}
                  testID={`trend-dot-${id}`}
                  transform={place}
                  r={i === selected ? SELECTED_DOT_RADIUS : DOT_RADIUS}
                  fill={palette.ink}
                />
              );
            })}
          </Svg>
        </View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    gap: SPACING.sm,
  },
  reading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: SPACING.md,
  },
  chart: {
    width: '100%',
    aspectRatio: WIDTH / HEIGHT,
    borderRadius: RADIUS.control,
  },
  drawing: {
    ...StyleSheet.absoluteFill,
    pointerEvents: 'none',
  },
  empty: {
    width: '100%',
    aspectRatio: WIDTH / HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
