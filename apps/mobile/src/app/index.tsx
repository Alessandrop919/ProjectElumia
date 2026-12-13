import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ElumiaLogo } from '@/components/ElumiaLogo';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export default function RootIndexScreen() {
  const { colors } = useTheme();

  return (
    <View
      style={[styles.container, { backgroundColor: colors.void }]}
      testID="root-index-loading"
    >
      <ElumiaLogo size={40} testID="root-index-logo" />
      <ActivityIndicator size="small" color={colors.brandAmber} />
      <Text style={[styles.text, { color: colors.inkSecondary }]}>
        SYS.00 // LOADING SESSION
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    padding: 24,
  },
  text: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
});
