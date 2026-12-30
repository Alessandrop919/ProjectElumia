// Three dock proposals for the design kit (US-0045 AC-6). Temporary: TASK-0361 keeps one of them in
// the shell and removes this file. The sky behind the dock (`sky`) is not drawn here.
import { useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { useTheme } from '@/features/theme/ThemeProvider';
import { moveTo } from '@/ui/motion';
import { Icon, type IconName } from '@/ui/primitives/Icon';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { DOCK_SIZE, dockHidden, dockLayout, type DockProps } from '@/ui/shell/Dock';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { MAX_CAPPED_FONT_SCALE, TYPE_ROLES } from '@/ui/tokens/typography';

/** `a`: a filled shape behind the section. `b`: icons only. `c`: a bar on the screen edge. */
export type DockVariant = 'a' | 'b' | 'c';

// The same sections as `Dock`, which keeps its own list private.
const SECTIONS: Record<string, { icon: IconName; label?: string }> = {
  home: { icon: 'today', label: 'Today' },
  workouts: { icon: 'lift' },
  nutrition: { icon: 'food' },
  profile: { icon: 'me' },
};

const ACTION_SIZE = 50;
const PRESSED_SCALE = 0.9;
const LINE_THICKNESS = 2;
const LINE_LENGTH = 24;

export function DockProposal({
  variant,
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  onQuickLog,
  layout: forcedLayout,
}: DockProps & { variant: DockVariant }) {
  const { palette, derived } = useTheme().firstLight;
  const { width } = useWindowDimensions();
  const layout = forcedLayout ?? dockLayout(width);
  const segments: readonly string[] = useSegments();

  if (dockHidden(segments)) {
    return null;
  }

  const left = layout === 'left';
  const bar = variant === 'c';
  const testID = `proposal-${variant}-${layout}`;
  // The central action takes one slot between the two halves of the sections.
  const middle = Math.ceil(state.routes.length / 2);
  const activeSlot = state.index < middle ? state.index : state.index + 1;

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
        testID={options.tabBarButtonTestID ?? `${testID}-tab-${route.name}`}
        variant={variant}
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

  const surface = { backgroundColor: palette.raised, borderColor: derived.line };

  return (
    <View
      testID={testID}
      style={
        left
          ? [
              styles.leftWrapper,
              bar
                ? [
                    styles.leftBar,
                    surface,
                    { width: DOCK_SIZE.leftWidth + insets.left, paddingLeft: insets.left },
                  ]
                : {
                    width: DOCK_SIZE.leftWidth + Math.max(insets.left, SPACING.xxl),
                    paddingLeft: Math.max(insets.left, SPACING.xxl),
                  },
            ]
          : [
              styles.bottomWrapper,
              bar
                ? [
                    styles.bottomBar,
                    surface,
                    {
                      paddingBottom: insets.bottom,
                      paddingLeft: insets.left,
                      paddingRight: insets.right,
                    },
                  ]
                : {
                    paddingTop: SPACING.sm,
                    paddingBottom: Math.max(insets.bottom, SPACING.md),
                    paddingLeft: Math.max(insets.left, SPACING.md),
                    paddingRight: Math.max(insets.right, SPACING.md),
                  },
            ]
      }
    >
      <View style={[left ? styles.leftFrame : styles.bottomFrame, !left && !bar && styles.capped]}>
        <View
          accessibilityRole="tablist"
          aria-orientation={left ? 'vertical' : 'horizontal'}
          style={[
            styles.fill,
            !bar && [styles.pill, surface],
            !bar && (left ? styles.leftPill : styles.bottomPill),
          ]}
        >
          <View style={[styles.fill, !left && styles.row]}>
            {variant === 'b' ? null : (
              <Indicator
                // Web merges animated styles: a new one per layout drops the old `left` or `top`.
                key={layout}
                testID={`${testID}-indicator`}
                variant={variant}
                vertical={left}
                slot={activeSlot}
                slots={state.routes.length + 1}
              />
            )}
            {tabs}
          </View>
        </View>
        {/* Outside the tab list, which may only hold tabs. */}
        <View style={styles.actionLayer}>
          <Action testID={`${testID}-action`} onPress={onQuickLog} />
        </View>
      </View>
    </View>
  );
}

interface IndicatorProps {
  testID: string;
  variant: 'a' | 'c';
  vertical: boolean;
  slot: number;
  slots: number;
}

/** A slot-sized view that moves between sections: the filled shape of A or the edge line of C. */
function Indicator({ testID, variant, vertical, slot, slots }: IndicatorProps) {
  const { palette, derived } = useTheme().firstLight;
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
        styles.indicator,
        vertical ? { left: 0, right: 0, height: length } : { top: 0, bottom: 0, width: length },
        variant === 'a' && (vertical ? styles.leftShapeSlot : styles.shapeSlot),
        variant === 'c' && (vertical ? styles.leftEdge : styles.topEdge),
        moving,
      ]}
    >
      {variant === 'a' ? (
        <View
          style={[
            styles.shape,
            { backgroundColor: derived.pressed, borderColor: palette.controlBorder },
          ]}
        />
      ) : (
        <View
          style={[
            vertical
              ? { width: LINE_THICKNESS, height: LINE_LENGTH }
              : { width: LINE_LENGTH, height: LINE_THICKNESS },
            { backgroundColor: palette.ink },
          ]}
        />
      )}
    </Animated.View>
  );
}

interface TabProps {
  testID: string;
  variant: DockVariant;
  icon?: IconName;
  label: string;
  accessibilityLabel: string;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}

function Tab(props: TabProps) {
  const { testID, variant, icon, label, accessibilityLabel, focused, onPress, onLongPress } = props;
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
        {/* A section without an icon keeps its text, so no slot is ever empty. */}
        {variant !== 'b' || focused || !icon ? (
          <View style={variant === 'b' && styles.wideLabel}>
            <Text
              testID={`${testID}-label`}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_CAPPED_FONT_SCALE}
              style={[TYPE_ROLES.micro, { color }]}
            >
              {label}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function Action({ testID, onPress }: { testID: string; onPress: () => void }) {
  const { palette } = useTheme().firstLight;
  const [pressed, setPressed] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();
  const scale = pressed ? PRESSED_SCALE : 1;
  const scaled = useAnimatedStyle(() => ({ transform: [{ scale: moveTo(scale, 'touch') }] }));

  return (
    <Pressable
      testID={testID}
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
  },
  bottomBar: {
    borderTopWidth: LINE_WIDTH,
  },
  leftWrapper: {
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  leftBar: {
    borderRightWidth: LINE_WIDTH,
  },
  bottomFrame: {
    width: '100%',
    height: DOCK_SIZE.height,
  },
  capped: {
    maxWidth: DOCK_SIZE.maxWidth,
  },
  leftFrame: {
    width: DOCK_SIZE.leftWidth,
    height: DOCK_SIZE.leftHeight,
    maxHeight: '100%',
  },
  fill: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
  },
  pill: {
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.pill,
  },
  bottomPill: {
    paddingHorizontal: SPACING.sm,
  },
  leftPill: {
    paddingVertical: SPACING.sm,
  },
  indicator: {
    position: 'absolute',
    pointerEvents: 'none',
  },
  shapeSlot: {
    paddingVertical: SPACING.xs,
  },
  // Inside the outline of the left pill.
  leftShapeSlot: {
    padding: SPACING.xs,
  },
  shape: {
    flex: 1,
    borderWidth: LINE_WIDTH,
    // A full pill is round on a narrow slot and cuts the ends of the label.
    borderRadius: RADIUS.control,
  },
  topEdge: {
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  leftEdge: {
    alignItems: 'flex-start',
    justifyContent: 'center',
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
  // The neighbors show no label, so the one label of B may be wider than its slot.
  wideLabel: {
    alignSelf: 'stretch',
    alignItems: 'center',
    marginHorizontal: -SPACING.sm,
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
