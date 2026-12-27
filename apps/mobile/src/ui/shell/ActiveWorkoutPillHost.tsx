// Where the active workout pill sits: DESIGN_SYSTEM.md Section 9.2. Above the dock, or from
// `960px` at the bottom of the window, under the content.
import { type Href, router, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/features/theme/ThemeProvider';
import {
  getElapsedSeconds,
  getRestRemainingSeconds,
  getSetCounts,
  type LiveWorkout,
} from '@/features/workouts/live-workout';
import { useLiveWorkout } from '@/features/workouts/live-workout-store';
import { useNow } from '@/lib/useNow';
import { ActiveWorkoutPill } from '@/ui/shell/ActiveWorkoutPill';
import { dockHidden, dockReservedSpace, useDockLayout } from '@/ui/shell/Dock';
import { setPillSpace } from '@/ui/shell/pill-space';
import { SPACING } from '@/ui/tokens';

export interface ActiveWorkoutPillHostProps {
  userId: string | undefined;
  /** Continues the sky of the screen behind the pill, as the dock does. */
  sky?: boolean;
}

/** Draws nothing, and reserves nothing, without a workout in progress or where the dock hides. */
export function ActiveWorkoutPillHost({ userId, sky = false }: ActiveWorkoutPillHostProps) {
  const workout = useLiveWorkout(userId);
  const segments: readonly string[] = useSegments();

  if (!workout || dockHidden(segments)) {
    return null;
  }
  return <PillArea workout={workout} sky={sky} />;
}

function PillArea({ workout, sky }: { workout: LiveWorkout; sky: boolean }) {
  const { palette } = useTheme().firstLight;
  const insets = useSafeAreaInsets();
  const layout = useDockLayout();
  const left = layout === 'left';

  useEffect(() => () => setPillSpace(0), []);

  return (
    <View
      testID="active-workout-pill-area"
      onLayout={(event) => setPillSpace(event.nativeEvent.layout.height)}
      style={[
        styles.area,
        {
          // At the bottom the dock below covers the safe area; on the left nothing does.
          paddingBottom: left ? Math.max(insets.bottom, SPACING.md) : 0,
          paddingLeft: left
            ? dockReservedSpace('left', insets).left + SPACING.md
            : Math.max(insets.left, SPACING.md),
          paddingRight: Math.max(insets.right, SPACING.md),
        },
        sky && { backgroundColor: palette.horizon },
      ]}
    >
      <Pill workout={workout} />
    </View>
  );
}

// The only part that shows a time: only it is drawn again each second.
function Pill({ workout }: { workout: LiveWorkout }) {
  const now = useNow();
  const { completed, total } = getSetCounts(workout);
  const restTotal = workout.rest?.totalSeconds ?? 0;

  return (
    <ActiveWorkoutPill
      testID="active-workout-pill"
      // The title can be emptied while it is edited.
      name={workout.title.trim() || 'Workout'}
      setsDone={completed}
      setsTotal={total}
      // A clock up to a second behind the start of the rest would read more than all of it.
      restRemaining={Math.min(getRestRemainingSeconds(workout, now), restTotal)}
      restTotal={restTotal}
      elapsed={getElapsedSeconds(workout, now)}
      onPress={() => router.navigate('/(app)/workouts/live' as Href, { withAnchor: true })}
    />
  );
}

const styles = StyleSheet.create({
  area: {
    width: '100%',
    paddingTop: SPACING.sm,
  },
});
