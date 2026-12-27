import { Stack } from 'expo-router';

import { useTheme } from '@/features/theme/ThemeProvider';

// Keep Diary/Meals/Foods root under any pushed lookup, scanner, targets, or editor screen.
export const unstable_settings = {
  initialRouteName: 'index',
};

export default function NutritionStackLayout() {
  const { palette } = useTheme().firstLight;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.sky },
      }}
    />
  );
}
