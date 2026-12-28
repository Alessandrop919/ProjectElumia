// Tab bar with a central action, at the bottom or on the left: DESIGN_SYSTEM.md Section 9.1.
import { useSegments } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useId, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Sky } from '@/ui/celestial/Sky';
import { moveTo } from '@/ui/motion';
import { Icon, type IconName } from '@/ui/primitives/Icon';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { BREAKPOINTS, LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { MAX_CAPPED_FONT_SCALE, TYPE_ROLES } from '@/ui/tokens/typography';

export type DockLayout = 'bottom' | 'left';

export const DOCK_SIZE = {
  /** Bottom layout: a pill of this height, no wider than `maxWidth`. */
  height: 68,
  maxWidth: 440,
  /** Left layout. */
  leftWidth: 84,
  leftHeight: 420,
} as const;

const ACTION_SIZE = 50;
const PRESSED_SCALE = 0.9;
const LIGHT_THICKNESS = 2;
// shortcut: on a pill under 338px or a left bar under 418px an end light starts on the curve, still
// inside the outline; shorten it with the slot if those sizes must use the straight edge only.
const LIGHT_LENGTH = 14;

export function dockLayout(width: number): DockLayout {
  return width >= BREAKPOINTS.wide ? 'left' : 'bottom';
}

export function useDockLayout(): DockLayout {
  return dockLayout(useWindowDimensions().width);
}

/** The height the dock takes at the bottom, or the width it takes on the left, while it shows. */
export function dockReservedSpace(layout: DockLayout, insets: { bottom: number; left: number }) {
  return layout === 'left'
    ? { bottom: 0, left: Math.max(insets.left, SPACING.xxl) + DOCK_SIZE.leftWidth }
    : { bottom: SPACING.sm + DOCK_SIZE.height + Math.max(insets.bottom, SPACING.md), left: 0 };
}

/** The loggers, editors, and details own a sticky action footer: no dock under it. */
export function dockHidden(segments: readonly string[]) {
  const leaf = segments[segments.length - 1];
  return (
    (segments.includes('workouts') &&
      (leaf === 'new' || leaf === '[id]' || leaf === 'edit' || leaf === 'start' || leaf === 'live')) ||
    (segments[0] === '(app)' && segments[1] === 'nutrition' && segments.length > 2)
  );
}

/** The dock decides these; route names and testIDs stay as the navigator has them. */
const SECTIONS: Record<string, { icon: IconName; label?: string }> = {
  home: { icon: 'today', label: 'Today' },
  workouts: { icon: 'lift' },
  nutrition: { icon: 'food' },
  profile: { icon: 'me' },
};

export type DockProps = BottomTabBarProps & {
  /** The central action. */
  onQuickLog: () => void;
  /** Overrides the layout chosen from the window width. */
  layout?: DockLayout;
  /** Continues the sky of the screen in the reserved space. */
  sky?: boolean;
};

export function Dock({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  onQuickLog,
  layout: forcedLayout,
  sky = false,
}: DockProps) {
  const { palette, derived } = useTheme().firstLight;
  const { width: windowWidth } = useWindowDimensions();
  const layout = forcedLayout ?? dockLayout(windowWidth);
  const segments: readonly string[] = useSegments();

  if (dockHidden(segments)) {
    return null;
  }

  const left = layout === 'left';
  // The central action takes one slot between the two halves of the sections.
  const middle = Math.ceil(state.routes.length / 2);
  const slots = state.routes.length + 1;
  const activeSlot = state.index < middle ? state.index : state.index + 1;
  const activeRoute = state.routes[state.index];
  const activeTestID =
    descriptors[activeRoute.key]?.options.tabBarButtonTestID ?? `tab-${activeRoute.name}`;

  const tabs = state.routes.map((route, index) => {
    const focused = state.index === index;
    const options = descriptors[route.key]?.options ?? {};
    const section = SECTIONS[route.name];
    const label =
      section?.label ??
      (typeof options.tabBarLabel === 'string'
        ? options.tabBarLabel
        : (options.title ?? route.name));

    return (
      <Tab
        key={route.key}
        testID={options.tabBarButtonTestID ?? `tab-${route.name}`}
        icon={section?.icon}
        label={label}
        accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
        focused={focused}
        onPress={() => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        }}
        onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
      />
    );
  });
  tabs.splice(middle, 0, <View key="action-slot" style={styles.slot} />);

  return (
    // No background unless `sky` is on: the reserved area shows the screen behind it.
    <View
      testID="precision-dock-wrapper"
      style={
        left
          ? [
              styles.leftWrapper,
              {
                width: dockReservedSpace('left', insets).left,
                paddingLeft: Math.max(insets.left, SPACING.xxl),
              },
            ]
          : [
              styles.bottomWrapper,
              {
                paddingBottom: Math.max(insets.bottom, SPACING.md),
                paddingLeft: Math.max(insets.left, SPACING.md),
                paddingRight: Math.max(insets.right, SPACING.md),
              },
              // The sky gradient ends with this color.
              sky && { backgroundColor: palette.horizon },
            ]
      }
    >
      {sky && left ? (
        <View style={styles.skyClip}>
          {/* As wide as the window: a narrow sky would crowd all its stars here. */}
          <View testID="precision-dock-sky-area" style={[styles.skyArea, { width: windowWidth }]}>
            <Sky testID="precision-dock-sky" />
          </View>
        </View>
      ) : null}
      <View style={left ? styles.leftFrame : styles.bottomFrame}>
        <View
          testID="precision-dock"
          accessibilityRole="tablist"
          aria-orientation={left ? 'vertical' : 'horizontal'}
          style={[
            styles.pill,
            left ? styles.leftPill : styles.bottomPill,
            { backgroundColor: palette.raised, borderColor: derived.line },
          ]}
        >
          <View style={[styles.track, !left && styles.row]}>
            <Light
              // Web merges animated styles: a new light per layout drops the old `left` or `top`.
              key={layout}
              testID={`${activeTestID}-active-indicator`}
              vertical={left}
              slot={activeSlot}
              slots={slots}
            />
            {tabs}
          </View>
        </View>
        {/* Outside the tab list, which may only hold tabs. */}
        <View style={styles.actionLayer}>
          <Action onPress={onQuickLog} />
        </View>
      </View>
    </View>
  );
}

interface LightProps {
  testID: string;
  vertical: boolean;
  slot: number;
  slots: number;
}

/** A short light on the outer edge, centered in a slot-sized view that moves between sections. */
function Light({ testID, vertical, slot, slots }: LightProps) {
  const { palette } = useTheme().firstLight;
  // Two docks on one page must not share a gradient id on web.
  const id = `${useId().replace(/\W/g, '')}dock`;
  const position = useSharedValue(slot);

  useEffect(() => {
    position.set(moveTo(slot, 'selection'));
  }, [position, slot]);

  const moving = useAnimatedStyle(() => {
    const offset = `${(position.get() * 100) / slots}%` as const;
    return vertical ? { top: offset } : { left: offset };
  });
  const length = `${100 / slots}%` as const;

  return (
    <Animated.View
      testID={testID}
      aria-hidden
      style={[
        styles.light,
        vertical
          ? { left: 0, width: LIGHT_THICKNESS, height: length }
          : { top: 0, height: LIGHT_THICKNESS, width: length },
        moving,
      ]}
    >
      <View
        testID="precision-dock-light"
        style={
          vertical
            ? { width: LIGHT_THICKNESS, height: LIGHT_LENGTH }
            : { width: LIGHT_LENGTH, height: LIGHT_THICKNESS }
        }
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient
              id={id}
              x1="0"
              y1="0"
              x2={vertical ? '0' : '1'}
              y2={vertical ? '1' : '0'}
            >
              <Stop offset={0} stopColor={palette.ink} stopOpacity={0} />
              <Stop offset={0.5} stopColor={palette.ink} stopOpacity={1} />
              <Stop offset={1} stopColor={palette.ink} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </View>
    </Animated.View>
  );
}

interface TabProps {
  testID: string;
  icon?: IconName;
  label: string;
  accessibilityLabel: string;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}

function Tab(props: TabProps) {
  const { testID, icon, label, accessibilityLabel, focused, onPress, onLongPress } = props;
  const { palette, derived } = useTheme().firstLight;
  const [pressed, setPressed] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();
  const color = focused ? palette.ink : palette.inkSecondary;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="tab"
      accessibilityLabel={accessibilityLabel}
      aria-selected={focused}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      {...focusProps}
      style={styles.slot}
    >
      <View
        style={[
          styles.surface,
          pressed && { backgroundColor: derived.pressed },
          focusVisible && focusRing(palette.ink),
        ]}
      >
        {icon ? <Icon name={icon} color={color} /> : null}
        <Text
          testID={`${testID}-label`}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_CAPPED_FONT_SCALE}
          style={[TYPE_ROLES.micro, { color }]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function Action({ onPress }: { onPress: () => void }) {
  const { palette } = useTheme().firstLight;
  const [pressed, setPressed] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();
  const scale = pressed ? PRESSED_SCALE : 1;
  const scaled = useAnimatedStyle(() => ({ transform: [{ scale: moveTo(scale, 'touch') }] }));

  return (
    <Pressable
      testID="precision-dock-action"
      accessibilityRole="button"
      accessibilityLabel="Quick log"
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      {...focusProps}
      style={styles.action}
    >
      <Animated.View
        style={[
          styles.actionSurface,
          { backgroundColor: palette.cta },
          focusVisible && focusRing(palette.ink),
          scaled,
        ]}
      >
        <Icon name="plus" size={24} color={palette.onCta} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bottomWrapper: {
    width: '100%',
    alignItems: 'center',
    paddingTop: SPACING.sm,
  },
  skyClip: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  skyArea: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  leftWrapper: {
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  bottomFrame: {
    width: '100%',
    maxWidth: DOCK_SIZE.maxWidth,
    height: DOCK_SIZE.height,
  },
  // A window shorter than the bar shrinks it.
  leftFrame: {
    width: DOCK_SIZE.leftWidth,
    height: DOCK_SIZE.leftHeight,
    maxHeight: '100%',
  },
  pill: {
    flex: 1,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.pill,
  },
  bottomPill: {
    paddingHorizontal: SPACING.sm,
  },
  leftPill: {
    paddingVertical: SPACING.sm,
  },
  track: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
  },
  light: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  slot: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    paddingVertical: SPACING.xs,
    ...NO_OUTLINE,
  },
  surface: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: RADIUS.pill,
  },
  actionLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'box-none',
  },
  action: {
    width: ACTION_SIZE,
    height: ACTION_SIZE,
    ...NO_OUTLINE,
  },
  actionSurface: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
  },
});
