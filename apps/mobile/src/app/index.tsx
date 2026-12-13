import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';

export default function RootIndexScreen() {
  const { colors } = useTheme();

  return (
    <View
      style={[styles.container, { backgroundColor: colors.background }]}
      testID="root-index-loading"
    >
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={[styles.text, { color: colors.textSecondary }]}>ProjectElumia</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  text: {
    fontSize: 15,
  },
});
