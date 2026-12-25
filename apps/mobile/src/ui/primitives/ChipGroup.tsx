// Single-choice row of pills: DESIGN_SYSTEM.md Section 7.
import { type ComponentRef, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/features/theme/ThemeProvider';
import { TOUCH_TIMING } from '@/ui/motion';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface ChipOption<T extends string = string> {
  value: T;
  label: string;
}

export interface ChipGroupProps<T extends string = string> {
  /** Accessible name of the radio group. */
  label: string;
  options: readonly ChipOption<T>[];
  /** A value that matches no option leaves every chip unchecked. */
  value: T;
  /** Not called when the selected chip is chosen again. */
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Also prefixes each chip, as `<testID>-<value>`. */
  testID?: string;
}

/** A selected chip keeps its fill when pressed, so the label keeps its contrast. */
const PRESSED_SCALE = 0.97;

const ARROW_STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

interface KeyEvent {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  preventDefault: () => void;
}

export function ChipGroup<T extends string = string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  testID,
}: ChipGroupProps<T>) {
  const chips = useRef<(ComponentRef<typeof View> | null)[]>([]);
  // One tab stop: the selected chip, or the first when none is.
  const tabStop = Math.max(
    options.findIndex((option) => option.value === value),
    0,
  );

  const select = (next: T) => {
    if (next !== value) {
      onChange(next);
    }
  };

  // react-native-web gives a radio neither arrow keys nor Space; Enter already presses it.
  const onKeyDown = (event: KeyEvent, index: number) => {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const step = ARROW_STEPS[event.key];
    if (step === undefined && event.key !== ' ') {
      return;
    }
    event.preventDefault();
    const next = (index + (step ?? 0) + options.length) % options.length;
    chips.current[next]?.focus();
    select(options[next].value);
  };

  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      aria-disabled={disabled}
      style={[styles.group, disabled && styles.disabled]}
    >
      {options.map((option, index) => (
        <Chip
          key={option.value}
          ref={(node) => {
            chips.current[index] = node;
          }}
          testID={testID && `${testID}-${option.value}`}
          label={option.label}
          selected={option.value === value}
          disabled={disabled}
          onPress={() => select(option.value)}
          // Web only: on Android, a negative tabIndex would take the chip out of keyboard focus.
          webProps={
            Platform.OS === 'web'
              ? {
                  tabIndex: !disabled && index === tabStop ? 0 : -1,
                  onKeyDown: (event: KeyEvent) => onKeyDown(event, index),
                }
              : undefined
          }
        />
      ))}
    </View>
  );
}

interface ChipProps {
  ref: (node: ComponentRef<typeof View> | null) => void;
  testID?: string;
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  /** `tabIndex` and a DOM-shaped `onKeyDown`, which React Native types differently. */
  webProps?: object;
}

function Chip({ ref, testID, label, selected, disabled, onPress, webProps }: ChipProps) {
  const { palette, derived } = useTheme().firstLight;
  const [pressed, setPressed] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();

  const active = pressed && !disabled;
  const fill = selected ? palette.cta : active ? derived.pressed : 'transparent';
  const edge = selected ? 'transparent' : derived.lineStrong;
  const ink = selected ? palette.onCta : palette.ink;
  const scale = active && selected ? PRESSED_SCALE : 1;
  const pillStyle = useAnimatedStyle(() => ({
    backgroundColor: withTiming(fill, TOUCH_TIMING),
    borderColor: withTiming(edge, TOUCH_TIMING),
    transform: [{ scale: withTiming(scale, TOUCH_TIMING) }],
  }));
  const textStyle = useAnimatedStyle(() => ({ color: withTiming(ink, TOUCH_TIMING) }));

  return (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={label}
      aria-checked={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      {...focusProps}
      {...webProps}
      style={styles.touch}
    >
      <Animated.View
        testID={testID && `${testID}-surface`}
        style={[styles.pill, focusVisible && focusRing(palette.ink), pillStyle]}
      >
        <Animated.Text style={[TYPE_ROLES.caption, styles.label, textStyle]}>{label}</Animated.Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  // Chips share the row; a label too long for a whole row wraps inside its chip.
  touch: {
    flexGrow: 1,
    flexShrink: 1,
    maxWidth: '100%',
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    ...NO_OUTLINE,
  },
  pill: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.pill,
    borderWidth: LINE_WIDTH,
  },
  label: {
    textAlign: 'center',
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
});
