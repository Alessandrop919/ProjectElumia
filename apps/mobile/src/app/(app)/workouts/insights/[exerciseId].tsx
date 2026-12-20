import { useLocalSearchParams } from 'expo-router';

import { ExerciseInsightsView } from '@/features/workouts/ExerciseInsightsView';

export default function ExerciseInsightsScreen() {
  const params = useLocalSearchParams<{ exerciseId?: string | string[] }>();
  const exerciseId =
    typeof params.exerciseId === 'string'
      ? params.exerciseId
      : Array.isArray(params.exerciseId)
        ? (params.exerciseId[0] ?? '')
        : '';

  return <ExerciseInsightsView key={exerciseId} exerciseId={exerciseId} />;
}
