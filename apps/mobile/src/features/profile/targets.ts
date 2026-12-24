// Activity target rules shared by the Profile form and the briefing targets modal.

export interface TargetRule {
  min: number;
  max: number;
  /** Shown while the profile has no stored value. */
  fallback: number;
  helperText: string;
  errorText: string;
}

function targetRule(min: number, max: number, fallback: number, unit: string): TargetRule {
  return {
    min,
    max,
    fallback,
    helperText: `${unit}, ${min} to ${max}.`,
    errorText: `Enter a whole number from ${min} to ${max}.`,
  };
}

export const WORKOUT_TARGET = targetRule(1, 14, 4, 'Workouts per week');
export const STEP_TARGET = targetRule(1000, 50000, 8000, 'Steps per day');

/** Returns the whole number typed by the user, or null when it is not within the rule. */
export function parseTarget(text: string, { min, max }: TargetRule): number | null {
  const value = /^\d+$/.test(text.trim()) ? Number(text) : NaN;
  return value >= min && value <= max ? value : null;
}
