import type { WorkoutTemplateSummaryResponse } from '@elumia/api-client';
import { listWorkoutTemplates } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ExerciseArtworkThumbnail, getSeriesColor } from '@/features/workouts/exercise-artwork';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load your templates. Check your connection and try again.';

function formatSetCount(count: number) {
  return `${count} ${count === 1 ? 'set' : 'sets'}`;
}

function formatLastUsed(isoString: string | null) {
  if (!isoString) {
    return 'Never used';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return `Last used ${isoString}`;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `Last used ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatTemplateMeta(template: WorkoutTemplateSummaryResponse) {
  return `${formatSetCount(template.set_count)} · ${formatLastUsed(template.last_used_at)}`;
}

/** The card body is one pressable, so its label has to carry everything it shows. */
function describeTemplate(template: WorkoutTemplateSummaryResponse) {
  const rows = template.exercises.map(
    (exercise) => `${exercise.exercise_name}, ${formatSetCount(exercise.set_count)}`,
  );
  return [`Open ${template.name}`, formatTemplateMeta(template), ...rows].join('. ');
}

export function TemplatesPanel() {
  const router = useRouter();
  const { colors } = useTheme();

  const [templates, setTemplates] = useState<WorkoutTemplateSummaryResponse[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Only the newest list request may write state (refocus, retry).
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await listWorkoutTemplates({ client: apiClient });
      if (request !== requestRef.current || result.response?.status === 401) {
        return;
      }
      if (result.data) {
        setTemplates(result.data);
        setLoadError(null);
        return;
      }
      setLoadError(parseApiError(result.error, LOAD_ERROR).message);
    } catch (err) {
      if (request === requestRef.current) {
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(load);
    }, [load]),
  );

  const retry = () => {
    setLoadError(null);
    void load();
  };

  const newTemplate = () => router.push('/(app)/workouts/templates/new' as Href);

  return (
    <>
      <Button
        label="+ New Template"
        variant="secondary"
        testID="templates-new-button"
        onPress={newTemplate}
      />

      {loadError ? (
        <ErrorBanner message={loadError} onRetry={retry} testID="templates-load-error" />
      ) : null}

      {templates === null ? (
        loadError ? null : (
          <View style={styles.loadingState} testID="templates-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[styles.meta, { color: colors.inkSecondary }]}>SYNCING TEMPLATES...</Text>
          </View>
        )
      ) : templates.length === 0 ? (
        <ObservatoryCard code="TEMPLATE // EMPTY" testID="templates-empty">
          <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>No templates yet</Text>
          <Text style={[styles.emptyBody, { color: colors.inkSecondary }]}>
            Your workout templates will appear here.
          </Text>
          <Button
            label="+ New Template"
            variant="secondary"
            testID="templates-empty-new-button"
            onPress={newTemplate}
          />
        </ObservatoryCard>
      ) : (
        templates.map((template) => (
          <ObservatoryCard
            key={template.id}
            code={template.name}
            testID={`template-card-${template.id}`}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={describeTemplate(template)}
              testID={`template-open-${template.id}`}
              onPress={() => router.push(`/(app)/workouts/templates/${template.id}` as Href)}
              style={styles.cardBody}
            >
              <Text style={[styles.meta, { color: colors.inkMuted }]}>
                {formatTemplateMeta(template)}
              </Text>

              {template.exercises.map((exercise, index) => (
                <View
                  key={`${index}-${exercise.exercise_id}`}
                  testID={`template-row-${template.id}-${index}`}
                  style={styles.exerciseRow}
                >
                  <ExerciseArtworkThumbnail
                    slug={exercise.exercise_slug}
                    muscleGroup={exercise.muscle_group}
                    equipment={exercise.equipment}
                    accentColor={getSeriesColor(colors, index)}
                    size={32}
                  />
                  <View style={styles.exerciseText}>
                    <Text
                      numberOfLines={1}
                      style={[styles.exerciseName, { color: colors.inkPrimary }]}
                    >
                      {exercise.exercise_name}
                    </Text>
                    <Text style={[styles.meta, { color: colors.inkMuted }]}>
                      {formatSetCount(exercise.set_count)}
                    </Text>
                  </View>
                </View>
              ))}
            </Pressable>
            <Button
              label="Start"
              variant="primary"
              size="sm"
              accessibilityLabel={`Start ${template.name}`}
              testID={`template-start-${template.id}`}
              onPress={() => router.push(`/(app)/workouts/templates/${template.id}/start` as Href)}
            />
          </ObservatoryCard>
        ))
      )}
    </>
  );
}

const styles = StyleSheet.create({
  loadingState: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 32,
  },
  meta: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  emptyTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  emptyBody: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  cardBody: {
    gap: 10,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  exerciseText: {
    flex: 1,
    gap: 1,
  },
  exerciseName: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
});
