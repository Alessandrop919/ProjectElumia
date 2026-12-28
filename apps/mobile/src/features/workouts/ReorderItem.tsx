// An exercise that changes place in an editor: US-0039 AC-6, AC-7.
import { Component, type ReactNode, useEffect, useLayoutEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { useTheme } from '@/features/theme/ThemeProvider';
import { SELECTION_TIMING } from '@/ui/motion';
import { RADIUS } from '@/ui/tokens';

/** How long the moved exercise stays lit; its slide ends within this time. */
export const HIGHLIGHT_MS = 1200;

const SLIDE = LinearTransition.duration(SELECTION_TIMING.duration).easing(SELECTION_TIMING.easing);

interface Move {
  movedId: string;
  otherId: string;
  message: string;
  /** As they were at the press: a later collapse or expand must not slide anything. */
  expandedIds: ReadonlySet<string>;
  /** What had the focus at the press, on web. */
  focused: HTMLElement | null;
}

/**
 * Web only. Moving a node in the page drops its focus, and the arrow of an exercise that reached
 * an end is disabled, so the other arrow of that exercise takes it.
 */
function restoreFocus(pressed: HTMLElement) {
  const target = pressed.matches(':disabled')
    ? pressed
        .closest('[data-testid^="workout-block-"]')
        ?.querySelector<HTMLElement>('[data-testid*="-move-"]:enabled')
    : pressed;
  if (target && document.activeElement !== target) target.focus();
}

/** The last move of one editor, for its `ReorderItem`s and its `ReorderAnnouncement`. */
export function useReorder(expandedIds: ReadonlySet<string>) {
  const [move, setMove] = useState<Move | null>(null);

  useEffect(() => {
    if (!move) return;
    const timer = setTimeout(() => setMove(null), HIGHLIGHT_MS);
    // iOS has no live regions, as in `LoadError`.
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(move.message, { queue: true });
    }
    return () => clearTimeout(timer);
  }, [move]);

  // After the page has its new order.
  useLayoutEffect(() => {
    if (move?.focused) restoreFocus(move.focused);
  }, [move]);

  /** Call with the order before the move, together with the change that applies it. */
  const recordMove = (
    blocks: readonly { localId: string; exerciseName: string }[],
    index: number,
    direction: -1 | 1,
  ) => {
    const moved = blocks[index];
    const other = blocks[index + direction];
    if (!moved || !other) return;
    setMove({
      movedId: moved.localId,
      otherId: other.localId,
      message: `${moved.exerciseName} moved to position ${index + direction + 1} of ${blocks.length}`,
      expandedIds,
      focused: Platform.OS === 'web' ? (document.activeElement as HTMLElement | null) : null,
    });
  };

  return { move, expandedIds, recordMove };
}

type Reorder = ReturnType<typeof useReorder>;

interface SlideViewProps {
  /** The move that involves this exercise, if any. */
  move: Move | null;
  testID: string;
  layout: typeof SLIDE | undefined;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * On web Reanimated leaves the name of a finished slide on the node, and keeps its keyframes for a
 * while. Moving the node in the page plays it again, so the new position is measured off by the
 * last slide. The name has to go after Reanimated has taken the old position, which may be mid
 * slide, and before the node moves: a class is needed for that, as React calls
 * `getSnapshotBeforeUpdate` of a child before its parent's, and both before changing the page.
 */
class SlideView extends Component<SlideViewProps> {
  private node: { style?: { animationName?: string } } | null = null;

  getSnapshotBeforeUpdate({ move }: SlideViewProps) {
    const style = this.node?.style;
    if (Platform.OS === 'web' && style && this.props.move && this.props.move !== move) {
      style.animationName = '';
    }
    return null;
  }

  // React asks for it beside `getSnapshotBeforeUpdate`.
  componentDidUpdate() {}

  private setNode = (node: unknown) => {
    this.node = node as SlideView['node'];
  };

  render() {
    const { move: _, ...view } = this.props;
    return <Animated.View ref={this.setNode} {...view} />;
  }
}

/** Wraps one exercise: key it by the same `localId` as `id`, so a move does not remount it. */
export function ReorderItem({
  id,
  reorder: { move, expandedIds },
  children,
}: {
  id: string;
  reorder: Reorder;
  children: ReactNode;
}) {
  const { derived } = useTheme().firstLight;
  const reduceMotion = useReducedMotion();
  const own = move && (move.movedId === id || move.otherId === id) ? move : null;
  const sliding = !reduceMotion && own?.expandedIds === expandedIds;

  return (
    <SlideView
      move={own}
      testID={`reorder-item-${id}`}
      // Only for a move, or every change of height above would slide the exercise too.
      layout={sliding ? SLIDE : undefined}
      style={[styles.item, move?.movedId === id && { backgroundColor: derived.pressed }]}
    >
      {children}
    </SlideView>
  );
}

/** Tells screen readers the new position; it stays in place, empty, between moves. */
export function ReorderAnnouncement({ reorder: { move } }: { reorder: Reorder }) {
  return (
    <View aria-live="polite" style={styles.hidden}>
      <Text testID="reorder-announcement" style={styles.unseen}>
        {move?.message ?? ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    borderRadius: RADIUS.control,
  },
  // Not `opacity: 0` or `display: 'none'`, which screen readers may skip.
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
  },
  unseen: {
    color: 'transparent',
  },
});
