// The screen shown while the session loads: US-0035 AC-6.
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Sky } from '@/ui/celestial/Sky';
import { Logo } from '@/ui/primitives/Logo';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const STAR_SIZE = 48;

export function StartupLoading({ testID, logoTestID }: { testID: string; logoTestID: string }) {
  const { palette } = useTheme().firstLight;

  return (
    <View testID={testID} style={[styles.screen, { backgroundColor: palette.sky }]}>
      <Sky />
      <Logo size={STAR_SIZE} showWordmark={false} testID={logoTestID} />
      <Text style={[TYPE_ROLES.body, styles.text, { color: palette.inkSecondary }]}>
        Loading your account
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xl,
    padding: SPACING.xl,
  },
  text: {
    textAlign: 'center',
  },
});
