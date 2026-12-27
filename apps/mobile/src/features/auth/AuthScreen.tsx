// The layout of the signed-out and onboarding screens: US-0035, DESIGN_SYSTEM.md Section 5.
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Logo } from '@/ui/primitives/Logo';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface AuthScreenProps {
  title: string;
  sentence: string;
  /** A drawing between the logo and the title. */
  art?: ReactNode;
  children?: ReactNode;
  testID?: string;
}

export function AuthScreen({ title, sentence, art, children, testID }: AuthScreenProps) {
  const { palette } = useTheme().firstLight;

  return (
    <Screen centered testID={testID}>
      <Logo />
      {art ? <View style={styles.art}>{art}</View> : null}
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[TYPE_ROLES.title, { color: palette.ink }]}>
          {title}
        </Text>
        <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>{sentence}</Text>
      </View>
      {children}
    </Screen>
  );
}

/** A boxed message of these screens: something that was sent or confirmed. */
export function AuthNote({ children, testID }: { children: ReactNode; testID?: string }) {
  const { derived } = useTheme().firstLight;

  return (
    <View
      testID={testID}
      style={[styles.note, { backgroundColor: derived.glass, borderColor: derived.lineStrong }]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  art: {
    alignItems: 'center',
  },
  head: {
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  note: {
    gap: SPACING.xs,
    padding: SPACING.lg,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
  },
});
