// Weekly Briefing score (US-0031 AC-3, AC-4): the score, its change, and the pillar weights, or
// the week without a score. The data comes by props; the section asks for nothing.
import type { WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { changeText } from '@/features/observatory/week-text';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { SPACING } from '@/ui/tokens';
import { heroRole, MAX_CAPPED_FONT_SCALE, TYPE_ROLES } from '@/ui/tokens/typography';

type Pillar = Pick<
  WeeklyObservatoryBriefingResponse['training'],
  'score' | 'effective_weight_pct'
>;

/** The part of a briefing that the section reads. */
export type ScoreData = Pick<
  WeeklyObservatoryBriefingResponse,
  'alignment_score' | 'delta_vs_previous_week' | 'is_current_week'
> & { training: Pillar; nutrition: Pillar; recovery: Pillar };

export interface ScoreSectionProps {
  data: ScoreData;
  /** Both are offered only on a current week without a score. */
  onLogWorkout: () => void;
  onLogFood: () => void;
}

/** Such as "Training 40%, nutrition 35%, recovery 25%"; a pillar without a score is left out. */
function weightsOf({ training, nutrition, recovery }: ScoreData) {
  const text = [
    ['training', training] as const,
    ['nutrition', nutrition] as const,
    ['recovery', recovery] as const,
  ]
    .filter(([, pillar]) => pillar.score !== null)
    .map(([name, pillar]) => `${name} ${pillar.effective_weight_pct}%`)
    .join(', ');
  return text && text[0].toUpperCase() + text.slice(1);
}

export function ScoreSection({ data, onLogWorkout, onLogFood }: ScoreSectionProps) {
  const { palette } = useTheme().firstLight;
  const { width } = useWindowDimensions();
  const ink = { color: palette.ink };
  const { alignment_score: score, delta_vs_previous_week: delta } = data;
  const weights = weightsOf(data);

  return (
    <View testID="weekly-briefing-index" style={styles.section}>
      {/* The layout shows no title; screen readers still get the heading. */}
      <Text accessibilityRole="header" style={styles.hidden}>
        Weekly alignment
      </Text>
      {score === null ? (
        <>
          <Text testID="weekly-briefing-empty" style={[TYPE_ROLES.body, ink]}>
            {data.is_current_week
              ? 'No data for this week yet. Log a workout or a meal to start the score.'
              : 'No data for this week'}
          </Text>
          {data.is_current_week && (
            <View style={styles.actions}>
              <Button
                testID="weekly-briefing-log-workout-button"
                label="Log workout"
                onPress={onLogWorkout}
              />
              <Button
                testID="weekly-briefing-log-food-button"
                variant="secondary"
                label="Log food"
                onPress={onLogFood}
              />
            </View>
          )}
        </>
      ) : (
        <>
          <View style={styles.main}>
            <Text
              testID="weekly-briefing-score"
              maxFontSizeMultiplier={MAX_CAPPED_FONT_SCALE}
              style={[heroRole(width), ink]}
            >
              {score}
            </Text>
            <Text testID="weekly-briefing-reading" style={[TYPE_ROLES.body, ink]}>
              alignment
              {delta !== null && (
                <Text testID="weekly-briefing-change">{`, ${changeText(delta)}`}</Text>
              )}
            </Text>
          </View>
          {weights !== '' && (
            <Text
              testID="weekly-briefing-formula"
              style={[TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }]}
            >
              {weights}
            </Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
  },
  // Wraps, so large text goes under the number instead of being cut.
  main: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: SPACING.md,
  },
  figures: {
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
});
