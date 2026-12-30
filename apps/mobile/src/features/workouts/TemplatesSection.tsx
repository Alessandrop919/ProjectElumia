// First Light workout template list: US-0033 AC-3, AC-11, AC-12.
import type { WorkoutTemplateSummaryResponse } from '@elumia/api-client';
import { listWorkoutTemplates } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { ExerciseArtwork } from './ExerciseArtwork';
import { CardGrid, CardLink } from './HistorySection';
import { countMuscleGroups } from './session-overview';
import { MuscleGroupList } from './SessionOverview';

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

/** The link's name carries everything the card lists. */
function describeTemplate(template: WorkoutTemplateSummaryResponse) {
  const rows = template.exercises.map(
    (exercise) => `${exercise.exercise_name}, ${formatSetCount(exercise.set_count)}`,
  );
  return [`Open ${template.name}`, formatTemplateMeta(template), ...rows].join('. ');
}

type TemplatesResult = {
  data?: WorkoutTemplateSummaryResponse[];
  error?: unknown;
  response?: { status: number };
};

const requestTemplates = (): Promise<TemplatesResult> =>
  listWorkoutTemplates({ client: apiClient });

export interface TemplatesSectionProps {
  /** Replaces the API request. Keep it stable: a new function reloads the list. */
  loadTemplates?: typeof requestTemplates;
  /** Replaces the router push. */
  onNavigate?: (href: Href) => void;
}

export function TemplatesSection({
  loadTemplates = requestTemplates,
  onNavigate,
}: TemplatesSectionProps) {
  const router = useRouter();

  const [templates, setTemplates] = useState<WorkoutTemplateSummaryResponse[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Only the newest list request may write state (refocus, retry).
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await loadTemplates();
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
  }, [loadTemplates]);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(load);
    }, [load]),
  );

  const retry = () => {
    setLoadError(null);
    void load();
  };

  const navigate = (href: Href) => (onNavigate ? onNavigate(href) : router.push(href));
  const newTemplate = () => navigate('/(app)/workouts/templates/new' as Href);

  return (
    <View style={styles.section}>
      <Button
        testID="templates-new-button"
        label="New template"
        variant="secondary"
        onPress={newTemplate}
      />

      <LoadError testID="templates-load-error" message={loadError} onRetry={retry} />

      {templates === null ? (
        loadError ? null : (
          <SkeletonGroup testID="templates-loading" label="Loading templates" style={styles.section}>
            <Skeleton height={160} />
            <Skeleton height={160} />
          </SkeletonGroup>
        )
      ) : templates.length === 0 ? (
        <View testID="templates-empty" style={styles.empty}>
          <EmptyState
            title="No templates yet"
            description="Your workout templates will appear here."
          />
          <Button testID="templates-empty-new-button" label="New template" onPress={newTemplate} />
        </View>
      ) : (
        <CardGrid>
          {templates.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              onOpen={() => navigate(`/(app)/workouts/templates/${template.id}` as Href)}
              onStart={() => navigate(`/(app)/workouts/templates/${template.id}/start` as Href)}
            />
          ))}
        </CardGrid>
      )}
    </View>
  );
}

function TemplateCard({
  template,
  onOpen,
  onStart,
}: {
  template: WorkoutTemplateSummaryResponse;
  onOpen: () => void;
  onStart: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;

  return (
    <View
      testID={`template-card-${template.id}`}
      style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.lineStrong }]}
    >
      <CardLink
        testID={`template-open-${template.id}`}
        title={template.name}
        meta={formatTemplateMeta(template)}
        accessibilityLabel={describeTemplate(template)}
        onPress={onOpen}
      />
      {/* Beside the link, so the rows are not part of the heading. A tap here opens it too. */}
      <Pressable
        accessible={false}
        focusable={false}
        tabIndex={-1}
        onPress={onOpen}
        style={styles.rows}
      >
        <MuscleGroupList
          groups={countMuscleGroups(template.exercises)}
          figureSize={32}
          testID={`template-${template.id}`}
        />
        {template.exercises.map((exercise, index) => (
          <View
            key={`${index}-${exercise.exercise_id}`}
            testID={`template-row-${template.id}-${index}`}
            style={styles.row}
          >
            <ExerciseArtwork
              slug={exercise.exercise_slug}
              muscleGroup={exercise.muscle_group}
              equipment={exercise.equipment}
              size={32}
            />
            <View style={styles.fill}>
              <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>
                {exercise.exercise_name}
              </Text>
              <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
                {formatSetCount(exercise.set_count)}
              </Text>
            </View>
          </View>
        ))}
      </Pressable>
      <Button
        testID={`template-start-${template.id}`}
        label="Start"
        size="sm"
        accessibilityLabel={`Start ${template.name}`}
        onPress={onStart}
        style={styles.action}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  empty: {
    alignItems: 'center',
    gap: SPACING.md,
  },
  card: {
    padding: SPACING.lg,
    gap: SPACING.sm,
    borderRadius: RADIUS.card,
    borderWidth: LINE_WIDTH,
  },
  rows: {
    gap: SPACING.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  fill: {
    flex: 1,
  },
  action: {
    alignSelf: 'flex-end',
  },
});
