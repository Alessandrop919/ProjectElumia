// A link that moves to another screen: DESIGN_SYSTEM.md Section 7.
import { useState } from 'react';
import { type PressableProps, Pressable, StyleSheet, Text } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

/** The rest of the props are what `<Link asChild>` passes down, `href` included. */
export interface TextLinkProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
}

export function TextLink({
  label,
  disabled,
  onFocus,
  onBlur,
  onPressIn,
  onPressOut,
  ...props
}: TextLinkProps) {
  const { palette, derived } = useTheme().firstLight;
  const [pressed, setPressed] = useState(false);
  const { focusVisible, focusProps } = useFocusVisible();

  return (
    <Pressable
      accessibilityRole="link"
      {...props}
      disabled={disabled}
      aria-disabled={Boolean(disabled)}
      onPressIn={(event) => {
        setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      onFocus={(event) => {
        focusProps.onFocus(event);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        focusProps.onBlur();
        onBlur?.(event);
      }}
      style={[
        styles.target,
        pressed && !disabled && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
        disabled && styles.disabled,
      ]}
    >
      <Text style={[TYPE_ROLES.label, styles.label, { color: palette.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
  label: {
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
});
