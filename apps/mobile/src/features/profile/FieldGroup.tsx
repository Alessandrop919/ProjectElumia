// A Profile control that has no error slot of its own, with the server error linked to it.
import { type ReactNode, useEffect, useId } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface FieldGroupProps {
  /** Accessible name of the group. */
  label: string;
  /** A blank message means no error. */
  error?: string | null;
  children: ReactNode;
  testID?: string;
}

export function FieldGroup({ label, error, children, testID }: FieldGroupProps) {
  const { spectrum } = useTheme().firstLight;
  const id = useId();
  const message = error?.trim() ? error : undefined;

  // Web announces the `alert` below; native has no equivalent that covers a newly shown view.
  useEffect(() => {
    if (message && Platform.OS !== 'web') {
      AccessibilityInfo.announceForAccessibility(message);
    }
  }, [message]);

  // Only web reads this.
  const webLink = { 'aria-describedby': message ? id : undefined };

  return (
    <View {...webLink} testID={testID} role="group" aria-label={label} style={styles.group}>
      {children}
      {message ? (
        <Text id={id} role="alert" style={[TYPE_ROLES.caption, { color: spectrum.dangerText }]}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: SPACING.sm,
  },
});
