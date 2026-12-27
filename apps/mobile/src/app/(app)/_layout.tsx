import { useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { liveWorkoutStore } from '@/features/workouts/live-workout-store';
import { ActiveWorkoutPillHost } from '@/ui/shell/ActiveWorkoutPillHost';
import { Dock, useDockLayout } from '@/ui/shell/Dock';
import { QuickLogSheet } from '@/ui/shell/QuickLogSheet';

export const unstable_settings = {
  initialRouteName: 'home',
};

export default function AppGroupLayout() {
  const { palette } = useTheme().firstLight;
  const { me, session } = useAuth();
  const userId = session?.user.id;
  const dockLayout = useDockLayout();
  const [quickLogVisible, setQuickLogVisible] = useState(false);
  const segments: readonly string[] = useSegments();
  // Every screen of these stacks is a First Light screen.
  const sky = ['home', 'workouts', 'nutrition', 'profile'].includes(segments[1]);

  // At every app open, so the workout in progress is back before anything asks for it (AC-11).
  useEffect(() => {
    if (!userId) return;
    liveWorkoutStore.load(userId);
    if (Platform.OS !== 'web') return;
    // Follows other tabs: a workout they saved must not be written back here and sent again.
    // It cannot wait for the save, because `Finish` writes the workout first.
    // shortcut: `Finish` in two tabs before either save commits can duplicate; lock across tabs
    // if this is reported.
    const follow = (event: StorageEvent) => {
      if (event.key === 'elumia.live-workout') liveWorkoutStore.load(userId);
    };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, [userId]);

  return (
    // The dock has no background: this one shows in the space it reserves.
    <View
      testID="app-tabs-container"
      style={[styles.container, { backgroundColor: palette.sky }]}
    >
      <Tabs
        tabBar={(props) => (
          <>
            {dockLayout === 'bottom' ? <ActiveWorkoutPillHost userId={userId} sky={sky} /> : null}
            <Dock {...props} sky={sky} onQuickLog={() => setQuickLogVisible(true)} />
          </>
        )}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: palette.sky },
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
      {/* Beside a left bar the navigator has no place under the screens. */}
      {dockLayout === 'left' ? <ActiveWorkoutPillHost userId={userId} sky={sky} /> : null}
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
