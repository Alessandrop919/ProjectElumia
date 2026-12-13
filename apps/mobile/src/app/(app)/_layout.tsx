import { Tabs } from 'expo-router/js-tabs';
import { SymbolView } from 'expo-symbols';
import { type ColorValue, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';

export const unstable_settings = {
  initialRouteName: 'home',
};

function renderHomeTabIcon({ color }: { color: ColorValue }) {
  return (
    <SymbolView
      name={{ ios: 'house.fill', android: 'home', web: 'home' }}
      tintColor={color}
      size={22}
    />
  );
}

function renderProfileTabIcon({ color }: { color: ColorValue }) {
  return (
    <SymbolView
      name={{ ios: 'person.crop.circle.fill', android: 'person', web: 'person' }}
      tintColor={color}
      size={22}
    />
  );
}

export default function AppGroupLayout() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const isWideWeb = Platform.OS === 'web' && width >= 640;

  return (
    <View
      testID="app-tabs-container"
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.background },
          tabBarActiveTintColor: colors.accentText,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: [
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.borderSubtle,
              borderColor: colors.borderSubtle,
            },
            isWideWeb && styles.wideWebTabBar,
          ],
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: 'Home',
            tabBarButtonTestID: 'tab-home',
            tabBarIcon: renderHomeTabIcon,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarButtonTestID: 'tab-profile',
            tabBarIcon: renderProfileTabIcon,
          }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  wideWebTabBar: {
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    marginBottom: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
});
