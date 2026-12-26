import {
  EQUIPMENT_OPTIONS,
  formatEquipmentLabel,
  formatMuscleGroupLabel,
  MUSCLE_GROUP_OPTIONS,
} from '@/features/workouts/exercise-options';

describe('exercise options', () => {
  it('uses sentence-case labels and no color data', () => {
    expect(formatMuscleGroupLabel('full_body')).toBe('Full body');
    expect(formatEquipmentLabel('cardio_machine')).toBe('Cardio machine');
    for (const option of [...MUSCLE_GROUP_OPTIONS, ...EQUIPMENT_OPTIONS]) {
      expect(Object.keys(option)).toEqual(['value', 'label']);
    }
  });
});
