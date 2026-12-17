import type { ExerciseResponse } from '@elumia/api-client';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ObservatoryCard } from '@/components/ObservatoryCard';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

import { ExerciseArtworkThumbnail, getSeriesColor } from './exercise-artwork';

export interface ExerciseBlockCardProps {
  block: {
    exerciseSlug: string | null;
    exerciseName: string;
    modality: 'strength' | 'cardio';
    muscleGroup: ExerciseResponse['muscle_group'];
    equipment: ExerciseResponse['equipment'];
    sets: readonly unknown[];
  };
  index: number;
  blockCount: number;
  disabled: boolean;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  /** Editor-specific controls placed before the reorder and remove controls. */
  headerAccessory?: React.ReactNode;
  children: React.ReactNode;
}

export function ExerciseBlockCard({
  block,
  index,
  blockCount,
  disabled,
  onMove,
  onRemove,
  headerAccessory,
  children,
}: ExerciseBlockCardProps) {
  const { colors } = useTheme();
  const blockNumber = String(index + 1).padStart(2, '0');
  const isFirst = index === 0;
  const isLast = index === blockCount - 1;

  return (
    <ObservatoryCard
      code={`BLK.${blockNumber} // ${block.exerciseName}`}
      testID={`workout-block-${index}`}
      headerRight={
        <View style={styles.blockHeaderActions}>
          {headerAccessory}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Move ${block.exerciseName} up`}
            accessibilityState={{ disabled: isFirst || disabled }}
            disabled={isFirst || disabled}
            testID={`block-${index}-move-up`}
            onPress={() => onMove(-1)}
            style={[
              styles.iconButton,
              { borderColor: colors.hairline },
              (isFirst || disabled) && styles.disabledControl,
            ]}
          >
            <Text style={[styles.iconButtonText, { color: colors.inkSecondary }]}>↑</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Move ${block.exerciseName} down`}
            accessibilityState={{ disabled: isLast || disabled }}
            disabled={isLast || disabled}
            testID={`block-${index}-move-down`}
            onPress={() => onMove(1)}
            style={[
              styles.iconButton,
              { borderColor: colors.hairline },
              (isLast || disabled) && styles.disabledControl,
            ]}
          >
            <Text style={[styles.iconButtonText, { color: colors.inkSecondary }]}>↓</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${block.exerciseName}`}
            accessibilityState={{ disabled }}
            disabled={disabled}
            testID={`block-${index}-remove`}
            onPress={onRemove}
            style={[
              styles.iconButton,
              { borderColor: colors.dangerBorder, backgroundColor: colors.dangerTint },
            ]}
          >
            <Text style={[styles.iconButtonText, { color: colors.dangerText }]}>
              Remove Exercise
            </Text>
          </Pressable>
        </View>
      }
    >
      <View style={styles.blockMetaRow}>
        <ExerciseArtworkThumbnail
          slug={block.exerciseSlug}
          muscleGroup={block.muscleGroup}
          equipment={block.equipment}
          accentColor={getSeriesColor(colors, index)}
          size={32}
          testID={`block-${index}-thumb`}
        />
        <View style={styles.blockMetaText}>
          <Text
            testID={`block-${index}-exercise-name`}
            style={[styles.blockName, { color: colors.inkPrimary }]}
          >
            {block.exerciseName}
          </Text>
          <Text style={[styles.blockModalityText, { color: colors.inkMuted }]}>
            {`${block.modality.toUpperCase()} · ${block.sets.length} ${
              block.sets.length === 1 ? 'SET' : 'SETS'
            }`}
          </Text>
        </View>
      </View>

      {children}
    </ObservatoryCard>
  );
}

const styles = StyleSheet.create({
  blockHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  iconButton: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  iconButtonText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    ...TABULAR_NUMS,
  },
  disabledControl: {
    opacity: 0.4,
  },
  blockMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  blockMetaText: {
    flex: 1,
    gap: 2,
  },
  blockName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  blockModalityText: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
});
