// Daily nutrition target suggestion card: US-0042 AC-5 to AC-8.
import {
  getNutritionTargetsSuggestion,
  type NutritionTargetsSuggestionResponse,
  type SuggestedNutritionTargets,
} from '@elumia/api-client';
import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatMacroGrams } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { useFocusLoad } from '@/lib/useFocusLoad';
import { Button } from '@/ui/primitives/Button';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load suggested targets. You can still set targets by hand.';

const ACTIVITY_LABELS: Record<SuggestedNutritionTargets['activity_level'], string> = {
  sedentary: 'Sedentary',
  lightly_active: 'Lightly active',
  moderately_active: 'Moderately active',
  very_active: 'Very active',
  extra_active: 'Extra active',
};

const GOAL_LABELS: Record<SuggestedNutritionTargets['goal'], string> = {
  lose: 'Lose weight',
  maintain: 'Maintain',
  gain: 'Gain weight',
};

const MISSING_FIELD_LABELS: Record<
  NutritionTargetsSuggestionResponse['missing_fields'][number],
  string
> = {
  weight_kg: 'Weight',
  height_cm: 'Height',
  birth_year: 'Birth year',
  activity_level: 'Activity level',
  goal: 'Goal',
};

export interface SuggestedTargetsProps {
  onApply: (suggestion: SuggestedNutritionTargets) => void;
  disabled?: boolean;
}

function formatKcalCount(kcal: number): string {
  return `${Math.round(kcal).toLocaleString('en-US')} kcal`;
}

function formatGoalDelta(deltaKcal: number): string {
  if (deltaKcal > 0) {
    return `+${deltaKcal.toLocaleString('en-US')} kcal`;
  }
  if (deltaKcal < 0) {
    return `-${Math.abs(deltaKcal).toLocaleString('en-US')} kcal`;
  }
  return '0 kcal';
}

function TargetMetric({
  testID,
  label,
  value,
  divided,
}: {
  testID: string;
  label: string;
  value: string;
  divided: boolean;
}) {
  const { palette, derived } = useTheme().firstLight;

  return (
    <View
      testID={testID}
      style={[
        styles.metricCell,
        divided && [styles.metricDivided, { borderLeftColor: derived.line }],
      ]}
    >
      <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{label}</Text>
      <Text style={[TYPE_ROLES.value, { color: palette.ink }]}>{value}</Text>
    </View>
  );
}

export function SuggestedTargets({ onApply, disabled = false }: SuggestedTargetsProps) {
  const router = useRouter();
  const { palette, derived } = useTheme().firstLight;

  const fetchSuggestion = useCallback(
    () => getNutritionTargetsSuggestion({ client: apiClient }),
    [],
  );

  const { data, loading, error, retry } = useFocusLoad(fetchSuggestion, LOAD_ERROR);

  // Stay silent on 401 while session teardown occurs.
  if (!loading && !error && !data) {
    return null;
  }

  const suggestion = data?.status === 'available' ? data.suggestion : null;

  return (
    <View
      testID="suggested-targets-card"
      style={[
        styles.card,
        {
          backgroundColor: derived.glass,
          borderColor: derived.rim,
        },
      ]}
    >
      <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
        Suggested Targets
      </Text>

      <LoadError testID="suggested-targets-load-error" message={error} onRetry={retry} />

      {loading && !data && !error ? (
        <SkeletonGroup
          testID="suggested-targets-loading"
          label="Loading suggested targets"
          style={styles.skeleton}
        >
          <Skeleton width="70%" height={18} />
          <Skeleton height={52} />
          <Skeleton width="90%" height={16} />
        </SkeletonGroup>
      ) : null}

      {data?.status === 'available' && suggestion ? (
        <View testID="suggested-targets-available" style={styles.section}>
          <View style={[styles.metricsRow, { borderColor: derived.line }]}>
            <TargetMetric
              testID="suggested-targets-calories"
              label="Calories"
              value={formatKcalCount(suggestion.calories_kcal)}
              divided={false}
            />
            <TargetMetric
              testID="suggested-targets-protein"
              label="Protein"
              value={formatMacroGrams(suggestion.protein_g)}
              divided
            />
            <TargetMetric
              testID="suggested-targets-carbs"
              label="Carbs"
              value={formatMacroGrams(suggestion.carbs_g)}
              divided
            />
            <TargetMetric
              testID="suggested-targets-fat"
              label="Fat"
              value={formatMacroGrams(suggestion.fat_g)}
              divided
            />
          </View>

          <View style={styles.copyGroup}>
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
              BMR (Mifflin-St Jeor): {formatKcalCount(suggestion.bmr_kcal)} ×{' '}
              {suggestion.activity_multiplier} ({ACTIVITY_LABELS[suggestion.activity_level]}) ={' '}
              {formatKcalCount(suggestion.tdee_kcal)} TDEE.
            </Text>
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
              Goal adjustment ({GOAL_LABELS[suggestion.goal]}):{' '}
              {formatGoalDelta(suggestion.goal_delta_kcal)}. Macro split: {suggestion.protein_pct}%
              protein / {suggestion.carbs_pct}% carbs / {suggestion.fat_pct}% fat.
            </Text>

            {suggestion.sex_averaged ? (
              <Text
                testID="suggested-targets-sex-averaged"
                style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
              >
                Because sex was not provided (Prefer not to say or empty), the mean of the male and
                female formulas was used.
              </Text>
            ) : null}

            {suggestion.calorie_floor_applied ? (
              <Text
                testID="suggested-targets-calorie-floor"
                style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
              >
                Target raised to the minimum daily floor of{' '}
                {formatKcalCount(suggestion.calorie_floor_kcal)}.
              </Text>
            ) : null}

            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
              Suggested targets are an estimate and are not medical advice. Consult a healthcare
              professional or dietitian for medical or individualized needs.
            </Text>

            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
              Pressing Apply fills the target inputs below without saving until you tap Save
              Targets.
            </Text>
          </View>

          <Button
            testID="suggested-targets-apply-button"
            label="Apply"
            variant="secondary"
            disabled={disabled}
            onPress={() => onApply(suggestion)}
          />
        </View>
      ) : null}

      {data?.status === 'missing_data' ? (
        <View testID="suggested-targets-missing-data" style={styles.section}>
          <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
            Add your missing body data to see suggested daily targets:
          </Text>
          <View style={styles.missingList}>
            {data.missing_fields.map((field) => (
              <Text
                key={field}
                testID={`suggested-targets-missing-${field}`}
                style={[TYPE_ROLES.caption, { color: palette.ink }]}
              >
                • {MISSING_FIELD_LABELS[field]}
              </Text>
            ))}
          </View>
          <Button
            testID="suggested-targets-body-data-button"
            label="Open Body Data"
            variant="secondary"
            disabled={disabled}
            onPress={() => router.push('/(app)/profile/body' as Href)}
          />
        </View>
      ) : null}

      {data?.status === 'under_18' ? (
        <View testID="suggested-targets-under-18" style={styles.section}>
          <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
            Suggested targets are not available for users under 18. These estimates are not medical
            advice; consult a healthcare professional or dietitian for individualized guidance.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.card,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  skeleton: {
    gap: SPACING.sm,
  },
  section: {
    gap: SPACING.md,
  },
  metricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    paddingVertical: SPACING.sm,
  },
  metricCell: {
    flexGrow: 1,
    flexBasis: 72,
    paddingHorizontal: SPACING.sm,
    gap: SPACING.xs,
  },
  metricDivided: {
    borderLeftWidth: LINE_WIDTH,
  },
  copyGroup: {
    gap: SPACING.xs,
  },
  missingList: {
    gap: SPACING.xs,
  },
});
