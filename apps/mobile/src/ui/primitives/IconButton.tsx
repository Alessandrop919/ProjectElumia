// Round button with one icon: DESIGN_SYSTEM.md Section 7.
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/features/theme/ThemeProvider';
import { TOUCH_TIMING } from '@/ui/motion';
import { Icon, type IconName } from '@/ui/primitives/Icon';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { MIN_TOUCH_TARGET, RADIUS } from '@/ui/tokens';

export interface IconButtonProps {
  icon: IconName;
  /** The accessible name: the action and its object, such as "Add to dinner". */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

export function IconButton({ icon, label, onPress, disabled = false, testID }: IconButtonProps) {
  const { palette, derived } = useTheme().firstLight;
  const [pressed, setPressed] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();

  const fill = pressed && !disabled ? derived.pressed : derived.fill;
  const touchStyle = useAnimatedStyle(() => ({ backgroundColor: withTiming(fill, TOUCH_TIMING) }));

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      {...focusProps}
      style={styles.touch}
    >
      <Animated.View
        testID={testID && `${testID}-surface`}
        style={[
          styles.circle,
          focusVisible && focusRing(palette.ink),
          disabled && styles.disabled,
          touchStyle,
        ]}
      >
        <Icon name={icon} color={palette.ink} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Its own size, so a stretching parent does not widen the touch area.
  touch: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    flexShrink: 0,
    borderRadius: RADIUS.pill,
    ...NO_OUTLINE,
  },
  circle: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
});
