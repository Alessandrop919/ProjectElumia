import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ScreenContainer } from '@/components/ScreenContainer';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { type DuplicateLock, HistoryPanel } from '@/features/workouts/HistoryPanel';
import { TemplatesPanel } from '@/features/workouts/TemplatesPanel';

type WorkoutsView = 'history' | 'templates';

const VIEW_OPTIONS = [
  { value: 'history', label: 'History' },
  { value: 'templates', label: 'Templates' },
] as const;

export default function WorkoutHistoryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  // A route parameter, not state: this screen stays mounted and History links must reset it.
  const params = useLocalSearchParams<{ view?: string }>();
  const view: WorkoutsView = params.view === 'templates' ? 'templates' : 'history';
  const duplicateLockRef = useRef<DuplicateLock>('idle');

  const logWorkout = () => router.push('/(app)/workouts/new' as Href);

  return (
    <ScreenContainer centered={false} testID="workout-history-screen">
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <Text style={[styles.kicker, { color: colors.inkMuted }]}>PRECISION LOG // HISTORY</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
            Workouts
          </Text>
        </View>
        <Button
          label="Catalog"
          variant="secondary"
          size="sm"
          testID="history-catalog-button"
          onPress={() => router.push('/(app)/workouts/exercises' as Href)}
        />
        <Button
          label="+ Log Workout"
          size="sm"
          testID="history-log-workout-button"
          onPress={logWorkout}
        />
      </View>

      <SegmentedControl<WorkoutsView>
        accessibilityLabel="Workouts view"
        value={view}
        onChange={(next) => router.setParams({ view: next })}
        options={VIEW_OPTIONS}
        testID="workouts-view"
      />

      {view === 'templates' ? (
        <TemplatesPanel />
      ) : (
        <HistoryPanel duplicateLockRef={duplicateLockRef} />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  titleBlock: {
    flexGrow: 1,
    gap: 2,
  },
  kicker: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 22,
    lineHeight: 28,
  },
});
