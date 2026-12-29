// Home day section (US-0030 AC-2 to AC-4): the planet, the main number, and the macro row.
// The data comes by props; the section asks for nothing.
import type { NutritionDiaryDayResponse } from '@elumia/api-client';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { DayPlanet } from '@/ui/celestial/DayPlanet';
import { targetShare } from '@/ui/celestial/geometry';
import type { MacroKey } from '@/ui/celestial/MacroOrbits';
import { Button } from '@/ui/primitives/Button';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { heroRole, MAX_CAPPED_FONT_SCALE, TYPE_ROLES } from '@/ui/tokens/typography';

const MACROS = [
  { key: 'protein', name: 'Protein', field: 'protein_g' },
  { key: 'carbs', name: 'Carbs', field: 'carbs_g' },
  { key: 'fat', name: 'Fat', field: 'fat_g' },
] as const;

const format = (value: number) => value.toLocaleString('en-US');

/**
 * Eaten and target are rounded first, and left or over comes from the rounded pair, so the three
 * numbers always agree. `goal` is `null` without a positive target.
 */
function amountOf(value: number, target: number | null | undefined) {
  return {
    eaten: Math.round(Math.max(0, value)),
    goal: targetShare(value, target) === null ? null : Math.round(target as number),
  };
}

function MacroCell({
  testID,
  name,
  color,
  eaten,
  goal,
  selected,
  onPress,
  divided,
}: {
  testID: string;
  name: string;
  color: string;
  eaten: number;
  goal: number | null;
  selected: boolean;
  /** Without it the cell is plain text. */
  onPress?: () => void;
  divided: boolean;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const over = goal !== null && eaten > goal ? `, ${format(eaten - goal)} over target` : '';
  const label =
    goal === null
      ? `${name}, ${format(eaten)} grams eaten`
      : `${name}, ${format(eaten)} of ${format(goal)} grams${over}`;
  const cell = [styles.cell, divided && [styles.divided, { borderLeftColor: derived.line }]];
  const content = (
    <>
      <View style={styles.name}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={[TYPE_ROLES.caption, { color: palette.ink }]}>{name}</Text>
      </View>
      <Text style={[TYPE_ROLES.value, styles.figures, { color: palette.ink }]}>
        {format(eaten)}
        <Text style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}>
          {goal === null ? ' g' : ` / ${format(goal)} g`}
        </Text>
      </Text>
    </>
  );

  if (!onPress) {
    return (
      <View testID={testID} accessible aria-label={label} style={cell}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      // A toggle button on the web; native has no "pressed" state.
      {...(Platform.OS === 'web' ? { 'aria-pressed': selected } : { 'aria-selected': selected })}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        cell,
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      {content}
      {selected && (
        <View testID={`${testID}-mark`} style={[styles.mark, { backgroundColor: color }]} />
      )}
    </Pressable>
  );
}

/** The part of the diary day that the section reads. */
export type DayData = Pick<
  NutritionDiaryDayResponse,
  'date' | 'targets_configured' | 'targets' | 'consumed'
>;

export interface DaySectionProps {
  /** The diary of the shown day, or `null` before the first load. */
  data: DayData | null;
  loading: boolean;
  /** Shown above the data when there is some. */
  error: string | null;
  retry: () => void;
  onSetTargets: () => void;
  /** True when showing a past day rather than today; defaults to `false`. */
  isPastDay?: boolean;
}

export function DaySection({
  data,
  loading,
  error,
  retry,
  onSetTargets,
  isPastDay = false,
}: DaySectionProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  const { width, fontScale } = useWindowDimensions();
  const [selected, setSelected] = useState<MacroKey | null>(null);

  const targets = data?.targets_configured ? data.targets : null;
  const calories = data
    ? amountOf(data.consumed.calories_kcal, targets?.calories_kcal)
    : { eaten: 0, goal: null };
  const macros = MACROS.map((macro) => ({
    ...macro,
    value: data?.consumed[macro.field] ?? 0,
    target: targets?.[macro.field],
    ...amountOf(data?.consumed[macro.field] ?? 0, targets?.[macro.field]),
  }));
  const [protein, carbs, fat] = macros;
  // Without targets there is nothing to select.
  const chosen = targets ? macros.find(({ key }) => key === selected) : undefined;
  const { eaten, goal } = chosen ?? calories;
  const unit = chosen ? `g ${chosen.name.toLowerCase()}` : 'kcal';
  const caption = `${unit} ${goal === null ? 'eaten' : eaten > goal ? 'over' : 'left'}`;
  const detail =
    goal === null
      ? null
      : `${format(eaten)} of ${format(goal)} ${chosen ? 'g' : 'eaten'}`;

  return (
    <View testID="home-daily-nutrition-card" style={styles.section}>
      {/* The layout shows no title; screen readers still get the heading. */}
      <Text accessibilityRole="header" style={styles.hidden}>
        {isPastDay ? 'Calories and macros' : 'Calories and macros today'}
      </Text>
      <LoadError testID="home-nutrition-error" message={error} onRetry={retry} />
      {data ? (
        <>
          <DayPlanet
            // A new day is not taken for reaching the target.
            key={data.date}
            testID="home-day-planet"
            calories={data.consumed.calories_kcal}
            target={targets?.calories_kcal}
            macros={
              targets
                ? { values: { protein, carbs, fat }, selected, onSelect: setSelected }
                : undefined
            }
          />
          <View style={styles.main}>
            <Text
              testID="home-day-number"
              maxFontSizeMultiplier={MAX_CAPPED_FONT_SCALE}
              style={[heroRole(width), { color: palette.ink }]}
            >
              {format(goal === null ? eaten : Math.abs(goal - eaten))}
            </Text>
            <View style={[styles.reading, { flexBasis: READING_WIDTH * fontScale }]}>
              <Text testID="home-day-caption" style={[TYPE_ROLES.label, { color: palette.ink }]}>
                {caption}
              </Text>
              {detail && (
                <Text
                  testID="home-day-detail"
                  style={[TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }]}
                >
                  {detail}
                </Text>
              )}
            </View>
          </View>
          <View
            role="group"
            aria-label="Macros"
            style={[styles.row, { borderColor: derived.line }]}
          >
            {macros.map(({ key, name, eaten: grams, goal: gramGoal }, index) => (
              <MacroCell
                key={key}
                testID={`home-nutrition-${key}`}
                name={name}
                color={spectrum[key]}
                eaten={grams}
                goal={gramGoal}
                selected={chosen?.key === key}
                onPress={
                  targets ? () => setSelected(selected === key ? null : key) : undefined
                }
                divided={index > 0}
              />
            ))}
          </View>
          {!targets && (
            <Button testID="home-set-targets-button" label="Set targets" onPress={onSetTargets} />
          )}
        </>
      ) : loading ? (
        <SkeletonGroup
          testID="home-nutrition-loading"
          label={isPastDay ? 'Loading nutrition' : "Loading today's nutrition"}
          style={styles.skeleton}
        >
          <Skeleton width={176} height={176} radius="pill" />
          <Skeleton width="60%" height={78} />
          <Skeleton height={64} />
        </SkeletonGroup>
      ) : null}
    </View>
  );
}

// The room the reading needs beside the number; with less, or with large text, it goes under.
const READING_WIDTH = 96;
const DOT_SIZE = 9;
const MARK_HEIGHT = 2;

const styles = StyleSheet.create({
  section: {
    gap: SPACING.lg,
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
    alignItems: 'flex-end',
    columnGap: SPACING.lg,
  },
  reading: {
    flexGrow: 1,
    flexShrink: 1,
    paddingBottom: SPACING.sm,
  },
  figures: {
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: LINE_WIDTH,
    borderBottomWidth: LINE_WIDTH,
  },
  cell: {
    flexGrow: 1,
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    padding: SPACING.md,
    gap: SPACING.xs,
    ...NO_OUTLINE,
  },
  divided: {
    borderLeftWidth: LINE_WIDTH,
  },
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: RADIUS.pill,
  },
  mark: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    bottom: 0,
    height: MARK_HEIGHT,
  },
  skeleton: {
    alignItems: 'center',
    gap: SPACING.lg,
  },
});
