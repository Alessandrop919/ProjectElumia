import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { type DuplicateLock, HistorySection } from '@/features/workouts/HistorySection';
import { TemplatesSection } from '@/features/workouts/TemplatesSection';
import { Button } from '@/ui/primitives/Button';
import { IconButton } from '@/ui/primitives/IconButton';
import { SegmentedControl } from '@/ui/primitives/SegmentedControl';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

type WorkoutsView = 'history' | 'templates';

const VIEW_OPTIONS = [
  { value: 'history', label: 'History' },
  { value: 'templates', label: 'Templates' },
] as const;

export default function WorkoutHistoryScreen() {
  const router = useRouter();
  const { me } = useAuth();
  const { palette } = useTheme().firstLight;
  // A route parameter, not state: this screen stays mounted and History links must reset it.
  const params = useLocalSearchParams<{ view?: string }>();
  const view: WorkoutsView = params.view === 'templates' ? 'templates' : 'history';
  const duplicateLockRef = useRef<DuplicateLock>('idle');

  return (
    <Screen testID="workout-history-screen" grid>
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.title, styles.title, { color: palette.ink }]}
        >
          Workouts
        </Text>
        <Button
          testID="history-catalog-button"
          label="Catalog"
          variant="secondary"
          size="sm"
          onPress={() => router.push('/(app)/workouts/exercises' as Href)}
        />
        <IconButton
          testID="history-log-workout-button"
          icon="plus"
          label="Log workout"
          onPress={() => router.push('/(app)/workouts/new' as Href)}
        />
      </View>

      <SegmentedControl<WorkoutsView>
        label="Workouts view"
        value={view}
        onChange={(next) => router.setParams({ view: next })}
        options={VIEW_OPTIONS}
        testID="workouts-view"
      />

      {view === 'templates' ? (
        <TemplatesSection />
      ) : (
        <HistorySection
          duplicateLockRef={duplicateLockRef}
          unitSystem={me?.profile?.unit_system ?? 'metric'}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    flexGrow: 1,
  },
});
