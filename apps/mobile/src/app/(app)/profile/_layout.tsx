import { Stack } from 'expo-router';

import { useTheme } from '@/features/theme/ThemeProvider';

// The Profile tab always reopens on its root screen; Integrations screens stack above it.
export const unstable_settings = {
  initialRouteName: 'index',
};

export default function ProfileStackLayout() {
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
