// An error of the whole form: DESIGN_SYSTEM.md Section 7.
import { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface FormErrorProps {
  /**
   * `null` or blank when nothing failed. Keep the component mounted then: a live region announces
   * only what is added to it later. While empty it takes no space.
   */
  message: string | null;
  /** Adds a `Dismiss` button. */
  onDismiss?: () => void;
  /** On the message, gone without one; the button adds `-dismiss`, the live region `-region`. */
  testID?: string;
}

export function FormError({ message, onDismiss, testID }: FormErrorProps) {
  const { spectrum } = useTheme().firstLight;
  const text = message?.trim() ? message : null;

  // iOS has no live regions; web and Android announce the region below.
  useEffect(() => {
    if (text && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
    }
  }, [text]);

  return (
    // Out of the flow while empty, so it adds no gap between its neighbors.
    <View
      testID={testID && `${testID}-region`}
      // Android drops a view it finds unneeded, and the live region with it.
      collapsable={false}
      role="status"
      aria-live="polite"
      style={!text && styles.empty}
    >
      {text ? (
        <View testID={testID} style={styles.content}>
          <Text style={[TYPE_ROLES.caption, { color: spectrum.dangerText }]}>{text}</Text>
          {onDismiss ? (
            <Button
              testID={testID && `${testID}-dismiss`}
              variant="ghost"
              size="sm"
              label="Dismiss"
              onPress={onDismiss}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    position: 'absolute',
  },
  content: {
    alignItems: 'flex-start',
    gap: SPACING.xs,
  },
});
