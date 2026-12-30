// Empty state with a Hairline figure (Horizon Ring default): DESIGN_SYSTEM.md Section 7.
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { EmptyFigure, type EmptyFigureKind } from '@/ui/figures/EmptyFigure';
import { Button } from '@/ui/primitives/Button';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface EmptyStateProps {
  /** What is missing. */
  title: string;
  /** One sentence on how to add it. */
  description: string;
  figure?: EmptyFigureKind;
  action?: { label: string; onPress: () => void };
  testID?: string;
}

export function EmptyState({
  title,
  description,
  figure = 'horizon',
  action,
  testID,
}: EmptyStateProps) {
  const { palette } = useTheme().firstLight;

  return (
    <View testID={testID} style={styles.container}>
      <EmptyFigure kind={figure} size={270} testID={testID && `${testID}-figure`} />
      <Text
        accessibilityRole="header"
        style={[TYPE_ROLES.heading, styles.text, { color: palette.ink }]}
      >
        {title}
      </Text>
      <Text style={[TYPE_ROLES.body, styles.text, { color: palette.inkSecondary }]}>
        {description}
      </Text>
      {action ? (
        <Button
          testID={testID && `${testID}-action`}
          label={action.label}
          onPress={action.onPress}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  text: {
    textAlign: 'center',
  },
  action: {
    marginTop: SPACING.sm,
  },
});
