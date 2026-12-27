// The structure of every First Light screen: DESIGN_SYSTEM.md Sections 5 and 7.
import { useSegments } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Sky } from '@/ui/celestial/Sky';
import { dockHidden, useDockLayout } from '@/ui/shell/Dock';
import { LAYOUT, SCREEN_MARGIN, SPACING } from '@/ui/tokens';

export interface ScreenProps {
  children: ReactNode;
  /** From `BREAKPOINTS.wide` it is a second column; below, it follows `children`. */
  side?: ReactNode;
  /** For a grid of cards: the wide width, as one column. */
  grid?: boolean;
  /** From `BREAKPOINTS.wide` the content is also centered vertically. */
  centered?: boolean;
  testID?: string;
}

export function Screen({ children, side, grid = false, centered = false, testID = 'screen' }: ScreenProps) {
  const { palette } = useTheme().firstLight;
  const insets = useSafeAreaInsets();
  const segments: readonly string[] = useSegments();
  // The same switch as the dock, so both always change together.
  const wide = useDockLayout() === 'left';
  const twoColumns = wide && Boolean(side);
  // The insets are the window's, not this view's: skip the edge the dock already covers.
  const docked = segments[0] === '(app)' && !dockHidden(segments);
  const margin = wide ? SCREEN_MARGIN.wide : SCREEN_MARGIN.phone;

  return (
    <View testID={testID} style={[styles.fill, { backgroundColor: palette.sky }]}>
      <Sky testID={`${testID}-sky`} />
      <View
        testID={`${testID}-safe-area`}
        style={[
          styles.fill,
          { paddingTop: insets.top, paddingBottom: docked && !wide ? 0 : insets.bottom },
        ]}
      >
        <KeyboardAvoidingView
          style={styles.fill}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            testID={`${testID}-scroll`}
            keyboardShouldPersistTaps="handled"
            // Android needs it when a screen is shown inside another scroll view, as in the kit.
            nestedScrollEnabled
            contentContainerStyle={[
              styles.content,
              wide && centered && styles.centered,
              {
                // An inset inside the margin is already cleared by it.
                paddingLeft: Math.max(margin, docked && wide ? 0 : insets.left),
                paddingRight: Math.max(margin, insets.right),
              },
            ]}
          >
            {/* One tree in both layouts, so a resize does not remount what was typed. */}
            <View
              testID={`${testID}-columns`}
              style={[
                styles.columns,
                wide && grid && styles.grid,
                twoColumns && styles.twoColumns,
              ]}
            >
              <View testID={`${testID}-main`} style={[styles.column, twoColumns && styles.main]}>
                {children}
              </View>
              {side ? (
                <View testID={`${testID}-side`} style={[styles.column, twoColumns && styles.side]}>
                  {side}
                </View>
              ) : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingVertical: SPACING.xxl,
  },
  centered: {
    justifyContent: 'center',
  },
  columns: {
    width: '100%',
    maxWidth: LAYOUT.phoneMaxWidth,
    alignSelf: 'center',
    gap: SPACING.lg,
  },
  grid: {
    maxWidth: LAYOUT.wideMaxWidth,
  },
  twoColumns: {
    maxWidth: LAYOUT.wideMaxWidth,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xxxl,
  },
  column: {
    gap: SPACING.lg,
  },
  main: {
    flex: LAYOUT.wideColumnRatio,
    minWidth: 0,
  },
  side: {
    flex: 1,
    minWidth: 0,
  },
});
