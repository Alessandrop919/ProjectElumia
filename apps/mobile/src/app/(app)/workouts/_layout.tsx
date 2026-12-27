import { Stack } from 'expo-router';

import { useTheme } from '@/features/theme/ThemeProvider';

// History sits under any screen opened from another tab, so the Workouts tab never
// reopens a left-over logger or detail.
export const unstable_settings = {
  initialRouteName: 'index',
};

export default function WorkoutsStackLayout() {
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
