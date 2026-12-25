// A failed load with its retry: DESIGN_SYSTEM.md Section 7.
import { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface LoadErrorProps {
  /**
   * `null` when nothing failed. Keep the component mounted then: a live region announces only
   * what is added to it later. While empty it takes no space.
   */
  message: string | null;
  onRetry: () => void;
  /** On the message, gone without one; the button adds `-retry`, the live region `-region`. */
  testID?: string;
}

export function LoadError({ message, onRetry, testID }: LoadErrorProps) {
  const { palette } = useTheme().firstLight;

  // iOS has no live regions; web and Android announce the region below.
  useEffect(() => {
    if (message && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
    }
  }, [message]);

  return (
    // Out of the flow while empty, so it adds no gap between its neighbors.
    <View
      testID={testID && `${testID}-region`}
      // Android drops a view it finds unneeded, and the live region with it.
      collapsable={false}
      role="status"
      aria-live="polite"
      style={!message && styles.empty}
    >
      {message ? (
        <View testID={testID} style={styles.content}>
          <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{message}</Text>
          <Button
            testID={testID && `${testID}-retry`}
            variant="secondary"
            label="Try again"
            onPress={onRetry}
          />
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
    gap: SPACING.md,
  },
});
