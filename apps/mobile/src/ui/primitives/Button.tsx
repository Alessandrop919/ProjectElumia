// Pill button: DESIGN_SYSTEM.md Section 7.
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/features/theme/ThemeProvider';
import { TOUCH_TIMING } from '@/ui/motion';
import { Icon, type IconName } from '@/ui/primitives/Icon';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { CONTROL_HEIGHT, LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = keyof typeof CONTROL_HEIGHT;

export interface ButtonProps {
  label: string;
  /** Decorative: the label alone names the button. */
  icon?: IconName;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  /** Keeps the width, ignores presses, and is announced as busy. */
  loading?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  /** Layout of the touch area, not the look of the pill. */
  style?: StyleProp<ViewStyle>;
}

/** Solid fills keep their color when pressed, so the label keeps its contrast. */
const PRESSED_SCALE = 0.97;

export function Button({
  label,
  icon,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  accessibilityLabel,
  testID,
  style,
}: ButtonProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  const [pressed, setPressed] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();
  const inactive = disabled || loading;

  const { fill, pressedFill, ink } = {
    primary: { fill: palette.cta, pressedFill: palette.cta, ink: palette.onCta },
    secondary: { fill: derived.fill, pressedFill: derived.pressed, ink: palette.ink },
    ghost: { fill: 'transparent', pressedFill: derived.pressed, ink: palette.ink },
    danger: { fill: spectrum.danger, pressedFill: spectrum.danger, ink: spectrum.onDanger },
  }[variant];

  const active = pressed && !inactive;
  const scale = active && fill === pressedFill ? PRESSED_SCALE : 1;
  const surface = active ? pressedFill : fill;
  const touchStyle = useAnimatedStyle(() => ({
    backgroundColor: withTiming(surface, TOUCH_TIMING),
    transform: [{ scale: withTiming(scale, TOUCH_TIMING) }],
  }));

  // The padding gives up what the edge takes, so the size does not change.
  const edge = variant === 'ghost' && {
    borderWidth: LINE_WIDTH,
    borderColor: palette.controlBorder,
    paddingHorizontal: paddings[size].paddingHorizontal - LINE_WIDTH,
    paddingVertical: paddings[size].paddingVertical - LINE_WIDTH,
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      aria-disabled={inactive}
      aria-busy={loading}
      disabled={inactive}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      {...focusProps}
      style={[styles.touch, style]}
    >
      <Animated.View
        testID={testID && `${testID}-surface`}
        style={[
          styles.pill,
          { minHeight: CONTROL_HEIGHT[size] },
          paddings[size],
          edge,
          icon && styles.withIcon,
          focusVisible && focusRing(palette.ink),
          disabled && styles.disabled,
          touchStyle,
        ]}
      >
        {icon ? (
          <View style={loading && styles.hidden}>
            <Icon name={icon} size={18} color={ink} />
          </View>
        ) : null}
        <Text
          style={[
            TYPE_ROLES.label,
            styles.label,
            { color: ink },
            icon && styles.besideIcon,
            loading && styles.hidden,
          ]}
        >
          {label}
        </Text>
        {loading ? (
          <View testID={testID && `${testID}-loading`} style={styles.spinner} aria-hidden>
            <ActivityIndicator size="small" color={ink} />
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

const paddings = StyleSheet.create({
  sm: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.xs },
  md: { paddingHorizontal: SPACING.xl, paddingVertical: SPACING.sm },
  lg: { paddingHorizontal: SPACING.xxl, paddingVertical: SPACING.md },
});

const styles = StyleSheet.create({
  touch: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    ...NO_OUTLINE,
  },
  pill: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
  },
  label: {
    textAlign: 'center',
  },
  withIcon: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  // A long label wraps inside the pill instead of pushing past it.
  besideIcon: {
    flexShrink: 1,
  },
  // The hidden label still takes its space, so the width does not change.
  hidden: {
    opacity: 0,
  },
  spinner: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
});
