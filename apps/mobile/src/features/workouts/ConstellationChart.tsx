import type {
  WorkoutSessionExerciseSetPoint,
  WorkoutSessionExerciseSummary,
  WorkoutSetResponse,
} from '@elumia/api-client';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Polyline } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

import { getSeriesColor } from './exercise-artwork';

export type ConstellationSetPoint = WorkoutSessionExerciseSetPoint;

export interface ConstellationExerciseSeries {
  exercise_id: string;
  exercise_name: string;
  modality: 'strength' | 'cardio';
  entry_order: number;
  sets: readonly ConstellationSetPoint[];
}

export interface ConstellationChartProps {
  series: readonly ConstellationExerciseSeries[];
  variant?: 'compact' | 'extended';
  testID?: string;
}

const CHART_VIEWBOX_WIDTH = 320;
const PADDING_X = 18;
const PADDING_Y = 14;

export function buildConstellationSeriesFromSets(
  sets: readonly WorkoutSetResponse[],
): ConstellationExerciseSeries[] {
  const sortedSets = [...sets].sort((a, b) =>
    a.entry_order !== b.entry_order
      ? a.entry_order - b.entry_order
      : a.set_number - b.set_number,
  );

  const grouped = new Map<string, ConstellationExerciseSeries>();
  for (const row of sortedSets) {
    const key = `${row.entry_order}:${row.exercise_id}`;
    let entry = grouped.get(key);
    if (!entry) {
      entry = {
        exercise_id: row.exercise_id,
        exercise_name: row.exercise_name,
        modality: row.modality,
        entry_order: row.entry_order,
        sets: [],
      };
      grouped.set(key, entry);
    }
    (entry.sets as ConstellationSetPoint[]).push({
      set_number: row.set_number,
      reps: row.reps,
      weight_kg: row.weight_kg,
      duration_seconds: row.duration_seconds,
      distance_km: row.distance_km,
      is_pr: row.is_pr,
    });
  }

  return Array.from(grouped.values()).sort((a, b) => a.entry_order - b.entry_order);
}

export function buildConstellationSeriesFromSummaries(
  exercises: readonly WorkoutSessionExerciseSummary[],
): ConstellationExerciseSeries[] {
  return [...exercises]
    .sort((a, b) => a.entry_order - b.entry_order)
    .map((item) => ({
      exercise_id: item.exercise_id,
      exercise_name: item.exercise_name,
      modality: item.modality,
      entry_order: item.entry_order,
      sets: [...item.sets].sort((a, b) => a.set_number - b.set_number),
    }));
}

function resolveSeriesMetricValues(series: ConstellationExerciseSeries): number[] {
  if (series.modality === 'strength') {
    const hasWeight = series.sets.some((set) => set.weight_kg != null && set.weight_kg > 0);
    if (hasWeight) {
      return series.sets.map((set) => set.weight_kg ?? 0);
    }
    return series.sets.map((set) => set.reps ?? 0);
  }

  const hasDistance = series.sets.some((set) => set.distance_km != null && set.distance_km > 0);
  if (hasDistance) {
    return series.sets.map((set) => set.distance_km ?? 0);
  }
  return series.sets.map((set) => set.duration_seconds ?? 0);
}

function normalizeSeriesPercentages(values: readonly number[]): number[] {
  if (values.length === 0) {
    return [];
  }
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  if (maxVal === minVal) {
    return values.map(() => 58);
  }
  return values.map((val) => 12 + ((val - minVal) / (maxVal - minVal)) * 76);
}

function buildAxisSetLabels(maxSets: number): number[] {
  if (maxSets <= 0) {
    return [];
  }
  if (maxSets <= 6) {
    return Array.from({ length: maxSets }, (_, idx) => idx + 1);
  }
  const step = Math.ceil((maxSets - 1) / 4);
  const labels: number[] = [];
  for (let i = 1; i < maxSets; i += step) {
    labels.push(i);
  }
  if (labels[labels.length - 1] !== maxSets) {
    labels.push(maxSets);
  }
  return labels;
}

export function ConstellationChart({
  series,
  variant = 'extended',
  testID = 'constellation-chart',
}: ConstellationChartProps) {
  const { colors } = useTheme();

  if (series.length === 0) {
    return null;
  }

  const maxSets = Math.max(1, ...series.map((item) => item.sets.length));
  const chartHeight = variant === 'compact' ? 96 : 136;
  const plotWidth = CHART_VIEWBOX_WIDTH - PADDING_X * 2;
  const plotHeight = chartHeight - PADDING_Y * 2;

  const xForSetIndex = (index: number): number => {
    if (maxSets <= 1) {
      return PADDING_X + plotWidth / 2;
    }
    return PADDING_X + (index / (maxSets - 1)) * plotWidth;
  };

  const yForPercent = (pct: number): number => {
    return PADDING_Y + ((100 - pct) / 100) * plotHeight;
  };

  const horizontalGridPcts = [20, 50, 80];
  const verticalTicks = Array.from({ length: maxSets }, (_, idx) => idx);
  const axisLabels = buildAxisSetLabels(maxSets);

  return (
    <View
      testID={testID}
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
        },
      ]}
    >
      <View style={[styles.captionRow, { borderBottomColor: colors.hairline }]}>
        <Text style={[styles.captionText, { color: colors.inkSecondary }]}>
          CONSTELLATION // BY SET
        </Text>
        <Text style={[styles.captionTelemetry, { color: colors.inkMuted }]}>
          {`${series.length} EX · S1→S${maxSets}`}
        </Text>
      </View>

      <View style={styles.svgSlot}>
        <Svg
          testID={`${testID}-svg`}
          width="100%"
          height={chartHeight}
          viewBox={`0 0 ${CHART_VIEWBOX_WIDTH} ${chartHeight}`}
        >
          {horizontalGridPcts.map((pct) => {
            const y = yForPercent(pct);
            return (
              <Line
                key={`h-${pct}`}
                x1={PADDING_X}
                y1={y}
                x2={CHART_VIEWBOX_WIDTH - PADDING_X}
                y2={y}
                stroke={colors.hairline}
                strokeWidth={0.75}
              />
            );
          })}

          {verticalTicks.map((idx) => {
            const x = xForSetIndex(idx);
            return (
              <Line
                key={`v-${idx}`}
                x1={x}
                y1={PADDING_Y}
                x2={x}
                y2={chartHeight - PADDING_Y}
                stroke={colors.hairline}
                strokeWidth={0.75}
                strokeDasharray="2 3"
              />
            );
          })}

          {series.map((item, seriesIndex) => {
            const color = getSeriesColor(colors, seriesIndex);
            const rawValues = resolveSeriesMetricValues(item);
            const percentages = normalizeSeriesPercentages(rawValues);
            const coords = item.sets.map((setPoint, setIndex) => ({
              x: xForSetIndex(setIndex),
              y: yForPercent(percentages[setIndex] ?? 58),
              isPr: setPoint.is_pr,
              setNumber: setPoint.set_number,
            }));

            const polylinePoints = coords.map((pt) => `${pt.x},${pt.y}`).join(' ');

            return (
              <G key={`${item.entry_order}-${item.exercise_id}`}>
                {coords.length >= 2 ? (
                  <Polyline
                    testID={`${testID}-line-${seriesIndex}`}
                    points={polylinePoints}
                    fill="none"
                    stroke={color}
                    strokeWidth={1.75}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ) : null}

                {coords.map((pt, setIdx) => (
                  <Circle
                    key={`node-${seriesIndex}-${setIdx}`}
                    testID={`${testID}-node-${seriesIndex}-${setIdx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={pt.isPr ? 4 : 3.25}
                    fill={pt.isPr ? colors.brandAmber : colors.recessed}
                    stroke={pt.isPr ? colors.brandAmber : color}
                    strokeWidth={1.75}
                  />
                ))}

                {coords
                  .filter((pt) => pt.isPr)
                  .map((pt, prIdx) => (
                    <Circle
                      key={`pr-ring-${seriesIndex}-${prIdx}`}
                      testID={`${testID}-pr-ring-${seriesIndex}-${pt.setNumber}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={7.5}
                      fill="none"
                      stroke={colors.brandAmber}
                      strokeWidth={1.25}
                      strokeDasharray="2.5 2"
                    />
                  ))}
              </G>
            );
          })}
        </Svg>
      </View>

      <View
        testID={`${testID}-axis-row`}
        style={[
          styles.axisRow,
          axisLabels.length === 1 && styles.axisRowCentered,
          { borderTopColor: colors.hairline },
        ]}
      >
        {axisLabels.map((setNum) => (
          <Text
            key={`axis-s-${setNum}`}
            style={[styles.axisLabel, { color: colors.inkMuted }]}
          >
            {`S${setNum}`}
          </Text>
        ))}
      </View>

      {variant === 'extended' ? (
        <View style={[styles.legendRow, { borderTopColor: colors.hairline }]}>
          {series.map((item, idx) => {
            const color = getSeriesColor(colors, idx);
            const hasPr = item.sets.some((set) => set.is_pr);
            return (
              <View
                key={`legend-${item.entry_order}-${item.exercise_id}`}
                style={styles.legendItem}
              >
                <View style={[styles.legendDot, { backgroundColor: color }]} />
                <Text
                  numberOfLines={1}
                  style={[styles.legendText, { color: colors.inkSecondary }]}
                >
                  {item.exercise_name}
                </Text>
                {hasPr ? (
                  <Text style={[styles.legendPrStar, { color: colors.brandAmber }]}>★</Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  captionText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  captionTelemetry: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 10,
    lineHeight: 14,
    ...TABULAR_NUMS,
  },
  svgSlot: {
    width: '100%',
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderTopWidth: 1,
  },
  axisRowCentered: {
    justifyContent: 'center',
  },
  axisLabel: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 10,
    lineHeight: 14,
    ...TABULAR_NUMS,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '48%',
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    flexShrink: 0,
  },
  legendText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 1,
  },
  legendPrStar: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 11,
    lineHeight: 14,
  },
});
