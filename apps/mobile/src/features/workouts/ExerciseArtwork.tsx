import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';

import {
  type ExerciseEquipment,
  type ExerciseMuscleGroup,
  getExerciseArtworkSource,
  renderCustomSvgGlyph,
} from './exercise-artwork';

export interface ExerciseArtworkProps {
  slug: string | null | undefined;
  muscleGroup: ExerciseMuscleGroup;
  equipment: ExerciseEquipment;
  size?: number;
  testID?: string;
}

/**
 * First Light exercise drawing, in `ink` only (US-0033 decision 4). Catalog exercises show their
 * movement asset; the others show a glyph chosen by muscle group and equipment.
 */
export function ExerciseArtwork({
  slug,
  muscleGroup,
  equipment,
  size = 36,
  testID,
}: ExerciseArtworkProps) {
  const { ink } = useTheme().firstLight.palette;
  const source = getExerciseArtworkSource(slug);

  return (
    <View testID={testID} style={[styles.frame, { width: size, height: size }]}>
      {source ? (
        <Image
          testID={testID ? `${testID}-image` : undefined}
          source={source}
          contentFit="contain"
          tintColor={ink}
          style={styles.image}
        />
      ) : (
        renderCustomSvgGlyph(muscleGroup, equipment, ink, ink)
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
