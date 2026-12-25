import { useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Dock, useDockLayout } from '@/ui/shell/Dock';
import { QuickLogSheet } from '@/ui/shell/QuickLogSheet';

export const unstable_settings = {
  initialRouteName: 'home',
};

export default function AppGroupLayout() {
  const { colors } = useTheme();
  const { me } = useAuth();
  const dockLayout = useDockLayout();
  const [quickLogVisible, setQuickLogVisible] = useState(false);
  const segments: readonly string[] = useSegments();
  // Only `Home` itself is a First Light screen: its briefing keeps the old background.
  const sky = segments[1] === 'home' && segments.length === 2;

  return (
    // The dock has no background: this one shows in the space it reserves.
    <View
      testID="app-tabs-container"
      style={[styles.container, { backgroundColor: colors.void }]}
    >
      <Tabs
        tabBar={(props) => (
          <Dock {...props} sky={sky} onQuickLog={() => setQuickLogVisible(true)} />
        )}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.void },
          // The navigator lays a left bar out beside the screens, a bottom one below them.
          tabBarPosition: dockLayout,
        }}
      >
        <Tabs.Screen name="home" options={{ title: 'Home', tabBarButtonTestID: 'tab-home' }} />
        <Tabs.Screen
          name="workouts"
          options={{ title: 'Workouts', tabBarButtonTestID: 'tab-workouts' }}
        />
        <Tabs.Screen
          name="nutrition"
          options={{ title: 'Nutrition', tabBarButtonTestID: 'tab-nutrition' }}
        />
        <Tabs.Screen
          name="profile"
          options={{ title: 'Profile', tabBarButtonTestID: 'tab-profile' }}
        />
      </Tabs>
      <QuickLogSheet
        testID="quick-log"
        visible={quickLogVisible}
        onClose={() => setQuickLogVisible(false)}
        timeZone={me?.profile?.timezone}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
