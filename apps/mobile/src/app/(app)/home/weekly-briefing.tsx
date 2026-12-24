import { type Href, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ScreenContainer } from '@/components/ScreenContainer';
import { WeeklyBriefingView } from '@/features/observatory/WeeklyBriefingView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES } from '@/features/theme/tokens';

export default function WeeklyBriefingScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const goBack = () => {
    if (router.canGoBack?.()) {
      router.back();
    } else {
      router.replace('/(app)/home' as Href);
    }
  };

  return (
    <ScreenContainer centered={false} testID="weekly-briefing-screen">
      <View style={styles.header}>
        <Button
          label="← Back"
          variant="ghost"
          size="sm"
          testID="weekly-briefing-back-button"
          onPress={goBack}
        />
        <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
          Weekly Briefing
        </Text>
      </View>
      <WeeklyBriefingView />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  title: {
    flexShrink: 1,
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 20,
    lineHeight: 26,
  },
});
