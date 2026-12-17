import type { ExternalActivityResponse } from '@elumia/api-client';

export type ExternalActivityType = ExternalActivityResponse['activity_type'];

const LABELS: Record<ExternalActivityType, string> = {
  walking: 'Walking',
  running: 'Running',
  cycling: 'Cycling',
  hiking: 'Hiking',
  swimming: 'Swimming',
  strength_training: 'Strength training',
  circuit_training: 'Circuit training',
  elliptical: 'Elliptical',
  rowing: 'Rowing',
  stair_stepper: 'Stair stepper',
  yoga: 'Yoga',
  pilates: 'Pilates',
  other: 'Other activity',
};

export function getActivityLabel(type: ExternalActivityType): string {
  return LABELS[type] ?? LABELS.other;
}

export const SAMSUNG_HEALTH_LABEL = 'Samsung Health';
