// Muscle group and equipment lists and labels, without colors. Lists are in display order.
import type { ExerciseWriteRequest } from '@elumia/api-client';

type MuscleGroup = ExerciseWriteRequest['muscle_group'];
type Equipment = ExerciseWriteRequest['equipment'];

export interface ExerciseOption<T extends string> {
  value: T;
  label: string;
}

export const MUSCLE_GROUP_OPTIONS: readonly ExerciseOption<MuscleGroup>[] = [
  { value: 'chest', label: 'Chest' },
  { value: 'back', label: 'Back' },
  { value: 'legs', label: 'Legs' },
  { value: 'shoulders', label: 'Shoulders' },
  { value: 'arms', label: 'Arms' },
  { value: 'core', label: 'Core' },
  { value: 'full_body', label: 'Full body' },
  { value: 'cardio', label: 'Cardio' },
];

export const EQUIPMENT_OPTIONS: readonly ExerciseOption<Equipment>[] = [
  { value: 'barbell', label: 'Barbell' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'machine', label: 'Machine' },
  { value: 'cable', label: 'Cable' },
  { value: 'bodyweight', label: 'Bodyweight' },
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'band', label: 'Band' },
  { value: 'cardio_machine', label: 'Cardio machine' },
  { value: 'none', label: 'None' },
  { value: 'other', label: 'Other' },
];

export function formatMuscleGroupLabel(group: MuscleGroup): string {
  return MUSCLE_GROUP_OPTIONS.find((item) => item.value === group)?.label ?? group;
}

export function formatEquipmentLabel(equipment: Equipment): string {
  return EQUIPMENT_OPTIONS.find((item) => item.value === equipment)?.label ?? equipment;
}
