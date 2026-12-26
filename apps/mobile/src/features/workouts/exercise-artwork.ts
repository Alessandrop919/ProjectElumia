import type { ExerciseResponse } from '@elumia/api-client';
import { Image, type ImageSource } from 'expo-image';
import { createElement } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import type { ThemeColors } from '@/features/theme/tokens';

export type ExerciseMuscleGroup = ExerciseResponse['muscle_group'];
export type ExerciseEquipment = ExerciseResponse['equipment'];

export const STANDARD_EXERCISE_SLUGS = [
  // Chest (5)
  'barbell-bench-press',
  'incline-dumbbell-press',
  'dumbbell-fly',
  'push-up',
  'chest-dip',
  // Back (6)
  'conventional-deadlift',
  'pull-up',
  'barbell-bent-over-row',
  'lat-pulldown',
  'seated-cable-row',
  'single-arm-dumbbell-row',
  // Legs (8)
  'barbell-back-squat',
  'front-squat',
  'romanian-deadlift',
  'leg-press',
  'bulgarian-split-squat',
  'walking-lunge',
  'leg-curl',
  'standing-calf-raise',
  // Shoulders (5)
  'overhead-press',
  'dumbbell-shoulder-press',
  'lateral-raise',
  'rear-delt-fly',
  'face-pull',
  // Arms (5)
  'barbell-curl',
  'hammer-curl',
  'tricep-rope-pushdown',
  'overhead-tricep-extension',
  'ez-bar-skullcrusher',
  // Core (4)
  'plank',
  'hanging-leg-raise',
  'cable-woodchop',
  'ab-wheel-rollout',
  // Full Body (2)
  'kettlebell-swing',
  'farmers-carry',
  // Cardio (10)
  'outdoor-run',
  'treadmill-run',
  'cycling',
  'stationary-bike',
  'rowing-machine',
  'swimming',
  'jump-rope',
  'elliptical',
  'stair-climber',
  'brisk-walk',
] as const;

export type StandardExerciseSlug = (typeof STANDARD_EXERCISE_SLUGS)[number];

// shortcut: single temporary placeholder cover for the 45 standard slugs, replace with 45 per-slug Observatory PNG assets in dedicated follow-up task
const PLACEHOLDER_MOVEMENT_ARTWORK: ImageSource = require('../../../assets/exercises/placeholder.png');

export const EXERCISE_ARTWORK_BY_SLUG: Record<StandardExerciseSlug, ImageSource> = {
  'barbell-bench-press': PLACEHOLDER_MOVEMENT_ARTWORK,
  'incline-dumbbell-press': PLACEHOLDER_MOVEMENT_ARTWORK,
  'dumbbell-fly': PLACEHOLDER_MOVEMENT_ARTWORK,
  'push-up': PLACEHOLDER_MOVEMENT_ARTWORK,
  'chest-dip': PLACEHOLDER_MOVEMENT_ARTWORK,
  'conventional-deadlift': PLACEHOLDER_MOVEMENT_ARTWORK,
  'pull-up': PLACEHOLDER_MOVEMENT_ARTWORK,
  'barbell-bent-over-row': PLACEHOLDER_MOVEMENT_ARTWORK,
  'lat-pulldown': PLACEHOLDER_MOVEMENT_ARTWORK,
  'seated-cable-row': PLACEHOLDER_MOVEMENT_ARTWORK,
  'single-arm-dumbbell-row': PLACEHOLDER_MOVEMENT_ARTWORK,
  'barbell-back-squat': PLACEHOLDER_MOVEMENT_ARTWORK,
  'front-squat': PLACEHOLDER_MOVEMENT_ARTWORK,
  'romanian-deadlift': PLACEHOLDER_MOVEMENT_ARTWORK,
  'leg-press': PLACEHOLDER_MOVEMENT_ARTWORK,
  'bulgarian-split-squat': PLACEHOLDER_MOVEMENT_ARTWORK,
  'walking-lunge': PLACEHOLDER_MOVEMENT_ARTWORK,
  'leg-curl': PLACEHOLDER_MOVEMENT_ARTWORK,
  'standing-calf-raise': PLACEHOLDER_MOVEMENT_ARTWORK,
  'overhead-press': PLACEHOLDER_MOVEMENT_ARTWORK,
  'dumbbell-shoulder-press': PLACEHOLDER_MOVEMENT_ARTWORK,
  'lateral-raise': PLACEHOLDER_MOVEMENT_ARTWORK,
  'rear-delt-fly': PLACEHOLDER_MOVEMENT_ARTWORK,
  'face-pull': PLACEHOLDER_MOVEMENT_ARTWORK,
  'barbell-curl': PLACEHOLDER_MOVEMENT_ARTWORK,
  'hammer-curl': PLACEHOLDER_MOVEMENT_ARTWORK,
  'tricep-rope-pushdown': PLACEHOLDER_MOVEMENT_ARTWORK,
  'overhead-tricep-extension': PLACEHOLDER_MOVEMENT_ARTWORK,
  'ez-bar-skullcrusher': PLACEHOLDER_MOVEMENT_ARTWORK,
  plank: PLACEHOLDER_MOVEMENT_ARTWORK,
  'hanging-leg-raise': PLACEHOLDER_MOVEMENT_ARTWORK,
  'cable-woodchop': PLACEHOLDER_MOVEMENT_ARTWORK,
  'ab-wheel-rollout': PLACEHOLDER_MOVEMENT_ARTWORK,
  'kettlebell-swing': PLACEHOLDER_MOVEMENT_ARTWORK,
  'farmers-carry': PLACEHOLDER_MOVEMENT_ARTWORK,
  'outdoor-run': PLACEHOLDER_MOVEMENT_ARTWORK,
  'treadmill-run': PLACEHOLDER_MOVEMENT_ARTWORK,
  cycling: PLACEHOLDER_MOVEMENT_ARTWORK,
  'stationary-bike': PLACEHOLDER_MOVEMENT_ARTWORK,
  'rowing-machine': PLACEHOLDER_MOVEMENT_ARTWORK,
  swimming: PLACEHOLDER_MOVEMENT_ARTWORK,
  'jump-rope': PLACEHOLDER_MOVEMENT_ARTWORK,
  elliptical: PLACEHOLDER_MOVEMENT_ARTWORK,
  'stair-climber': PLACEHOLDER_MOVEMENT_ARTWORK,
  'brisk-walk': PLACEHOLDER_MOVEMENT_ARTWORK,
};

export function getExerciseArtworkSource(slug: string | null | undefined): ImageSource | null {
  if (!slug) {
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(EXERCISE_ARTWORK_BY_SLUG, slug)) {
    return EXERCISE_ARTWORK_BY_SLUG[slug as StandardExerciseSlug];
  }
  return null;
}

/**
 * Deterministic Observatory chart series color palette derived strictly from
 * active Space Theme tokens so exercise color bars and ConstellationChart
 * trajectories match across sessions and themes.
 */
export function getSeriesPalette(colors: ThemeColors): readonly string[] {
  return [
    colors.accentPrimary,
    colors.accentSecondary,
    colors.warn,
    colors.inkPrimary,
    colors.brandAmber,
    colors.inkSecondary,
  ];
}

export function getSeriesColor(colors: ThemeColors, index: number): string {
  const palette = getSeriesPalette(colors);
  const safeIndex = ((index % palette.length) + palette.length) % palette.length;
  return palette[safeIndex];
}

/** The only source of the custom glyph shapes, shared with `ExerciseArtwork`. */
export function renderCustomSvgGlyph(
  muscleGroup: ExerciseMuscleGroup,
  equipment: ExerciseEquipment,
  strokeColor: string,
  accentColor: string,
) {
  if (muscleGroup === 'cardio' || equipment === 'cardio_machine') {
    return createElement(
      Svg,
      { width: 22, height: 22, viewBox: '0 0 24 24', testID: 'custom-artwork-svg-cardio' },
      createElement(Path, {
        d: 'M3 13 L7 13 L9.5 6 L13.5 18 L16.5 10 L18.5 13 L21 13',
        stroke: strokeColor,
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        fill: 'none',
      }),
      createElement(Circle, { cx: 13.5, cy: 18, r: 1.6, fill: accentColor }),
    );
  }

  if (equipment === 'barbell' || equipment === 'dumbbell') {
    return createElement(
      Svg,
      { width: 22, height: 22, viewBox: '0 0 24 24', testID: 'custom-artwork-svg-freeweight' },
      createElement(Line, {
        x1: 4,
        y1: 12,
        x2: 20,
        y2: 12,
        stroke: strokeColor,
        strokeWidth: 1.8,
        strokeLinecap: 'round',
      }),
      createElement(Rect, {
        x: 6,
        y: 7,
        width: 2.5,
        height: 10,
        fill: strokeColor,
      }),
      createElement(Rect, {
        x: 15.5,
        y: 7,
        width: 2.5,
        height: 10,
        fill: strokeColor,
      }),
      createElement(Circle, { cx: 12, cy: 12, r: 1.8, fill: accentColor }),
    );
  }

  if (equipment === 'cable' || equipment === 'machine' || equipment === 'band') {
    return createElement(
      Svg,
      { width: 22, height: 22, viewBox: '0 0 24 24', testID: 'custom-artwork-svg-rig' },
      createElement(Rect, {
        x: 5,
        y: 5,
        width: 14,
        height: 14,
        stroke: strokeColor,
        strokeWidth: 1.5,
        fill: 'none',
      }),
      createElement(Line, {
        x1: 12,
        y1: 5,
        x2: 12,
        y2: 15,
        stroke: strokeColor,
        strokeWidth: 1.5,
      }),
      createElement(Circle, { cx: 12, cy: 15, r: 2, fill: accentColor }),
    );
  }

  // Bodyweight, kettlebell, core, or other custom exercises: Observatory crosshair star
  return createElement(
    Svg,
    { width: 22, height: 22, viewBox: '0 0 24 24', testID: 'custom-artwork-svg-observatory' },
    createElement(Circle, {
      cx: 12,
      cy: 12,
      r: 7,
      stroke: strokeColor,
      strokeWidth: 1.5,
      fill: 'none',
    }),
    createElement(Line, { x1: 12, y1: 3, x2: 12, y2: 7, stroke: strokeColor, strokeWidth: 1.4 }),
    createElement(Line, { x1: 12, y1: 17, x2: 12, y2: 21, stroke: strokeColor, strokeWidth: 1.4 }),
    createElement(Line, { x1: 3, y1: 12, x2: 7, y2: 12, stroke: strokeColor, strokeWidth: 1.4 }),
    createElement(Line, { x1: 17, y1: 12, x2: 21, y2: 12, stroke: strokeColor, strokeWidth: 1.4 }),
    createElement(Circle, { cx: 12, cy: 12, r: 2.2, fill: accentColor }),
  );
}

export interface ExerciseArtworkThumbnailProps {
  slug: string | null | undefined;
  muscleGroup: ExerciseMuscleGroup;
  equipment: ExerciseEquipment;
  accentColor?: string;
  size?: number;
  testID?: string;
}

/**
 * Framed Observatory movement thumbnail with a left color bar in the
 * caller-provided `accentColor` (chart series color in the logger, detail and
 * history; muscle group color in the catalog and picker). Standard catalog
 * exercises render their local movement asset; custom exercises
 * (`slug == null`) render a vector Observatory SVG fallback keyed by muscle
 * group and equipment.
 */
export function ExerciseArtworkThumbnail({
  slug,
  muscleGroup,
  equipment,
  accentColor,
  size = 36,
  testID,
}: ExerciseArtworkThumbnailProps) {
  const { colors } = useTheme();
  const barColor = accentColor ?? colors.accentPrimary;
  const artworkSource = getExerciseArtworkSource(slug);

  return createElement(
    View,
    {
      testID,
      style: [
        styles.frame,
        {
          width: size,
          height: size,
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
        },
      ],
    },
    createElement(View, {
      testID: testID ? `${testID}-bar` : undefined,
      style: [styles.colorBar, { backgroundColor: barColor }],
    }),
    createElement(
      View,
      { style: styles.artworkSlot },
      artworkSource
        ? createElement(Image, {
            testID: testID ? `${testID}-image` : undefined,
            source: artworkSource,
            contentFit: 'contain',
            style: styles.image,
          })
        : renderCustomSvgGlyph(muscleGroup, equipment, colors.inkSecondary, barColor),
    ),
  );
}

const styles = StyleSheet.create({
  frame: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
    flexShrink: 0,
  },
  colorBar: {
    width: 3,
    height: '100%',
  },
  artworkSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
