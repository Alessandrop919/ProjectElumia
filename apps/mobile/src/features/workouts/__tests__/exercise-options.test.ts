import {
  EQUIPMENT_OPTIONS,
  formatEquipmentLabel,
  formatMuscleGroupLabel,
  MUSCLE_GROUP_OPTIONS,
} from '@/features/workouts/exercise-options';
import * as legacy from '@/features/workouts/ExercisePickerModal';

describe('exercise options', () => {
  it('uses sentence-case labels and no color data', () => {
    expect(formatMuscleGroupLabel('full_body')).toBe('Full body');
    expect(formatEquipmentLabel('cardio_machine')).toBe('Cardio machine');
    for (const option of [...MUSCLE_GROUP_OPTIONS, ...EQUIPMENT_OPTIONS]) {
      expect(Object.keys(option)).toEqual(['value', 'label']);
    }
  });

  it('keeps the legacy picker lists and formatters as they were', () => {
    expect(legacy.MUSCLE_GROUP_SECTIONS.map(({ key, label }) => `${key}:${label}`)).toEqual([
      'chest:CHEST',
      'back:BACK',
      'legs:LEGS',
      'shoulders:SHOULDERS',
      'arms:ARMS',
      'core:CORE',
      'full_body:FULL BODY',
      'cardio:CARDIO',
    ]);
    const flat = ({ value, label, code }: { value: string; label: string; code?: string }) =>
      `${value}:${label}:${code}`;
    expect(legacy.MUSCLE_GROUP_OPTIONS.map(flat)).toEqual([
      'chest:Chest:CHEST',
      'back:Back:BACK',
      'legs:Legs:LEGS',
      'shoulders:Shoulders:SHOULDERS',
      'arms:Arms:ARMS',
      'core:Core:CORE',
      'full_body:Full Body:FULL BODY',
      'cardio:Cardio:CARDIO',
    ]);
    expect(legacy.EQUIPMENT_OPTIONS.map(flat)).toEqual([
      'barbell:Barbell:BARBELL',
      'dumbbell:Dumbbell:DUMBBELL',
      'machine:Machine:MACHINE',
      'cable:Cable:CABLE',
      'bodyweight:Bodyweight:BODYWEIGHT',
      'kettlebell:Kettlebell:KETTLEBELL',
      'band:Band:BAND',
      'cardio_machine:Cardio Machine:CARDIO MACHINE',
      'none:None:NONE',
      'other:Other:OTHER',
    ]);
    expect(legacy.formatMuscleGroupLabel('full_body')).toBe('FULL BODY');
    expect(legacy.formatEquipmentLabel('cardio_machine')).toBe('Cardio Machine');
  });
});
