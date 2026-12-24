import { Stack } from 'expo-router';

import { useTheme } from '@/features/theme/ThemeProvider';

// Keeps index beneath a detail screen opened directly, so Back returns to Home.
export const unstable_settings = {
  initialRouteName: 'index',
};

export default function HomeStackLayout() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.void },
      }}
    />
  );
}
