import {
  type BottomTabBarProps,
  Tabs,
} from 'expo-router/js-tabs';
import { useSegments } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  type ColorValue,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export const unstable_settings = {
  initialRouteName: 'home',
};

function renderHomeTabIcon({ color }: { color: ColorValue }) {
  return (
    <SymbolView
      name={{ ios: 'house.fill', android: 'home', web: 'home' }}
      tintColor={color}
      size={19}
    />
  );
}

function renderWorkoutsTabIcon({ color }: { color: ColorValue }) {
  return (
    <SymbolView
      name={{
        ios: 'figure.strengthtraining.traditional',
        android: 'fitness_center',
        web: 'fitness_center',
      }}
      tintColor={color}
      size={19}
    />
  );
}

function renderNutritionTabIcon({ color }: { color: ColorValue }) {
  return (
    <SymbolView
      name={{
        ios: 'fork.knife',
        android: 'restaurant',
        web: 'restaurant',
      }}
      tintColor={color}
      size={19}
    />
  );
}

function renderProfileTabIcon({ color }: { color: ColorValue }) {
  return (
    <SymbolView
      name={{ ios: 'person.crop.circle.fill', android: 'person', web: 'person' }}
      tintColor={color}
      size={19}
    />
  );
}

export function PrecisionDock({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  const { colors, resolvedScheme } = useTheme();
  const { width } = useWindowDimensions();
  const isWideWeb = Platform.OS === 'web' && width >= 640;
  const isDark = resolvedScheme === 'dark';
  const segments: readonly string[] = useSegments();

  // The loggers, editors, and details own a sticky action footer: no dock under it.
  const leaf = segments[segments.length - 1];
  if (
    (segments.includes('workouts') &&
      (leaf === 'new' || leaf === '[id]' || leaf === 'edit' || leaf === 'start')) ||
    (segments[0] === '(app)' && segments[1] === 'nutrition' && segments.length > 2)
  ) {
    return null;
  }

  const activeTextColor = isDark ? colors.brandAmber : colors.inkPrimary;
  const inactiveTextColor = colors.inkSecondary;

  return (
    <View
      testID="precision-dock-wrapper"
      style={[
        styles.dockWrapper,
        {
          backgroundColor: isWideWeb ? colors.void : colors.surface,
          paddingBottom: isWideWeb ? 12 : insets.bottom,
        },
      ]}
    >
      <View
        accessibilityRole="tablist"
        testID="precision-dock"
        style={[
          styles.dockBar,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.hairline,
            borderColor: colors.hairline,
          },
          isWideWeb ? styles.wideWebDock : styles.nativeDock,
        ]}
      >
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const descriptor = descriptors[route.key];
          const options = descriptor?.options ?? {};
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : (options.title ?? route.name);
          const testID = options.tabBarButtonTestID ?? `tab-${route.name}`;
          const tintColor = focused ? activeTextColor : inactiveTextColor;

          const handlePress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const handleLongPress = () => {
            emitter.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              accessibilityState={{ selected: focused }}
              testID={testID}
              onPress={handlePress}
              onLongPress={handleLongPress}
              style={({ pressed }) => [
                styles.dockCell,
                index > 0 && {
                  borderLeftWidth: 1,
                  borderLeftColor: colors.hairline,
                },
                focused && {
                  backgroundColor: colors.brandAmberTint,
                },
                pressed && !focused && {
                  backgroundColor: colors.elevated,
                },
              ]}
            >
              {focused ? (
                <View
                  testID={`${testID}-active-indicator`}
                  style={[
                    styles.activeTopIndicator,
                    { backgroundColor: colors.brandAmber },
                  ]}
                />
              ) : null}

              {options.tabBarIcon ? (
                <View style={styles.iconSlot}>
                  {options.tabBarIcon({ focused, color: tintColor, size: 19 })}
                </View>
              ) : null}

              <Text
                numberOfLines={1}
                testID={`${testID}-label`}
                style={[
                  styles.dockLabel,
                  {
                    color: tintColor,
                    fontFamily: focused
                      ? FONT_FAMILIES.monoSemiBold
                      : FONT_FAMILIES.monoMedium,
                  },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function AppGroupLayout() {
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';

  return (
    <View
      testID="app-tabs-container"
      style={[styles.container, { backgroundColor: colors.void }]}
    >
      <Tabs
        tabBar={(props) => <PrecisionDock {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.void },
          tabBarActiveTintColor: isDark ? colors.brandAmber : colors.inkPrimary,
          tabBarInactiveTintColor: colors.inkSecondary,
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
          name="workouts"
          options={{
            title: 'Workouts',
            tabBarButtonTestID: 'tab-workouts',
            tabBarIcon: renderWorkoutsTabIcon,
          }}
        />
        <Tabs.Screen
          name="nutrition"
          options={{
            title: 'Nutrition',
            tabBarButtonTestID: 'tab-nutrition',
            tabBarIcon: renderNutritionTabIcon,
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
  dockWrapper: {
    width: '100%',
    alignItems: 'center',
  },
  dockBar: {
    flexDirection: 'row',
    height: 56,
    width: '100%',
    overflow: 'hidden',
  },
  nativeDock: {
    borderTopWidth: 1,
  },
  wideWebDock: {
    maxWidth: 600,
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 2,
  },
  dockCell: {
    flex: 1,
    height: '100%',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 4,
  },
  activeTopIndicator: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
  },
  iconSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockLabel: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
    ...TABULAR_NUMS,
  },
});
