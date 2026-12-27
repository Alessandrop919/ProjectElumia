// Equal segments in one pill with a moving selection: DESIGN_SYSTEM.md Section 7.
import { type ComponentRef, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/features/theme/ThemeProvider';
import { SELECTION_TIMING, TOUCH_TIMING } from '@/ui/motion';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { GEOLOGICA, TYPE_ROLES } from '@/ui/tokens/typography';

export interface SegmentOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

/** Two to four views of the same content. */
export type SegmentOptions<T extends string = string> =
  | readonly [SegmentOption<T>, SegmentOption<T>]
  | readonly [SegmentOption<T>, SegmentOption<T>, SegmentOption<T>]
  | readonly [SegmentOption<T>, SegmentOption<T>, SegmentOption<T>, SegmentOption<T>];

export interface SegmentedControlProps<T extends string = string> {
  /** Accessible name of the radio group. */
  label: string;
  options: SegmentOptions<T>;
  /** A value that matches no option leaves every segment unchecked. */
  value: T;
  /** Not called when the selected segment is chosen again. */
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Also prefixes each segment, as `<testID>-<value>`. */
  testID?: string;
}

/** The selection does not change under the finger, so the selected label shrinks instead. */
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

export function SegmentedControl<T extends string = string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  testID,
}: SegmentedControlProps<T>) {
  const { derived } = useTheme().firstLight;
  const segments = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const enabled = options.flatMap((option, index) => (option.disabled ? [] : [index]));
  // One tab stop: the selected segment, or the first enabled one.
  const tabStop = enabled.includes(selectedIndex) ? selectedIndex : enabled[0];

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
    let next = index;
    // Arrows pass over disabled segments.
    if (step !== undefined) {
      do {
        next = (next + step + options.length) % options.length;
      } while (next !== index && options[next].disabled);
    }
    if (!options[next].disabled) {
      segments.current[next]?.focus();
      select(options[next].value);
    }
  };

  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      aria-disabled={disabled}
      style={[styles.track, { backgroundColor: derived.fill }, disabled && styles.disabled]}
    >
      <View style={styles.row}>
        {selectedIndex >= 0 && (
          <Selection
            testID={testID && `${testID}-selection`}
            index={selectedIndex}
            count={options.length}
          />
        )}
        {options.map((option, index) => (
          <Segment
            key={option.value}
            ref={(node) => {
              segments.current[index] = node;
            }}
            testID={testID && `${testID}-${option.value}`}
            label={option.label}
            selected={index === selectedIndex}
            disabled={disabled || Boolean(option.disabled)}
            // The whole group is already dimmed when it is disabled.
            dimmed={!disabled && Boolean(option.disabled)}
            onPress={() => select(option.value)}
            // Web only: on Android, a negative tabIndex would take it out of keyboard focus.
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
    </View>
  );
}

/** The pill behind the selected segment. */
function Selection({ testID, index, count }: { testID?: string; index: number; count: number }) {
  const { palette, derived } = useTheme().firstLight;
  const left = `${(index * 100) / count}%` as const;
  const moving = useAnimatedStyle(() => ({ left: withTiming(left, SELECTION_TIMING) }));

  return (
    <Animated.View
      testID={testID}
      style={[
        styles.selection,
        {
          width: `${100 / count}%`,
          backgroundColor: palette.raised,
          borderColor: derived.lineStrong,
        },
        moving,
      ]}
    />
  );
}

interface SegmentProps {
  ref: (node: ComponentRef<typeof View> | null) => void;
  testID?: string;
  label: string;
  selected: boolean;
  disabled: boolean;
  dimmed: boolean;
  onPress: () => void;
  /** `tabIndex` and a DOM-shaped `onKeyDown`, which React Native types differently. */
  webProps?: object;
}

function Segment(props: SegmentProps) {
  const { ref, testID, label, selected, disabled, dimmed, onPress, webProps } = props;
  const { palette, derived } = useTheme().firstLight;
  const [pressed, setPressed] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();

  const active = pressed && !disabled;
  const fill = active && !selected ? derived.pressed : 'transparent';
  // `inkSecondary` over two tinted layers would fall below 4.5:1 while pressed.
  const ink = selected || active ? palette.ink : palette.inkSecondary;
  const scale = active && selected ? PRESSED_SCALE : 1;
  const surfaceStyle = useAnimatedStyle(() => ({
    backgroundColor: withTiming(fill, TOUCH_TIMING),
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
      style={[styles.touch, dimmed && styles.disabled]}
    >
      <Animated.View
        testID={testID && `${testID}-surface`}
        style={[styles.surface, focusVisible && focusRing(palette.ink), surfaceStyle]}
      >
        <Animated.Text
          style={[TYPE_ROLES.caption, styles.label, selected && styles.selectedLabel, textStyle]}
        >
          {label}
        </Animated.Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    padding: SPACING.xs,
    borderRadius: RADIUS.pill,
  },
  // Holds the selection, so its percentages do not count the track padding.
  row: {
    flexDirection: 'row',
  },
  selection: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: RADIUS.pill,
    borderWidth: LINE_WIDTH,
    pointerEvents: 'none',
  },
  // Equal widths, whatever the labels: a long one wraps inside its segment.
  touch: {
    flex: 1,
    minWidth: 0,
    minHeight: MIN_TOUCH_TARGET,
    ...NO_OUTLINE,
  },
  surface: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.pill,
  },
  label: {
    textAlign: 'center',
  },
  selectedLabel: {
    fontFamily: GEOLOGICA.medium,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
});
