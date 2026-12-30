// Name, region, units, and activity targets of the account: US-0034 AC-1, AC-3, AC-9.
import { StyleSheet, Text, View } from 'react-native';

import { FieldGroup } from '@/features/profile/FieldGroup';
import {
  LOCALE_OPTIONS,
  TIMEZONE_OPTIONS,
  withCurrentOption,
} from '@/features/profile/preferences';
import { MAX_DISPLAY_NAME_LENGTH } from '@/features/profile/profile-form';
import { STEP_TARGET, WORKOUT_TARGET } from '@/features/profile/targets';
import type { useProfileForm } from '@/features/profile/useProfileForm';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Icon } from '@/ui/primitives/Icon';
import { SegmentedControl, type SegmentOptions } from '@/ui/primitives/SegmentedControl';
import { SelectField } from '@/ui/primitives/SelectField';
import { TextField } from '@/ui/primitives/TextField';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export type PreferencesSectionProps = Pick<
  ReturnType<typeof useProfileForm>,
  | 'displayName'
  | 'setDisplayName'
  | 'locale'
  | 'setLocale'
  | 'timezone'
  | 'setTimezone'
  | 'unitSystem'
  | 'setUnitSystem'
  | 'workoutTarget'
  | 'setWorkoutTarget'
  | 'stepTarget'
  | 'setStepTarget'
  | 'fieldErrors'
> & { disabled?: boolean };

const UNIT_OPTIONS: SegmentOptions<'metric' | 'imperial'> = [
  { value: 'metric', label: 'Metric' },
  { value: 'imperial', label: 'Imperial' },
];

export function PreferencesSection({
  displayName,
  setDisplayName,
  locale,
  setLocale,
  timezone,
  setTimezone,
  unitSystem,
  setUnitSystem,
  workoutTarget,
  setWorkoutTarget,
  stepTarget,
  setStepTarget,
  fieldErrors,
  disabled = false,
}: PreferencesSectionProps) {
  const { palette } = useTheme().firstLight;

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Icon name="me" color={palette.inkSecondary} />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.shrink, { color: palette.ink }]}
        >
          You
        </Text>
      </View>

      <TextField
        testID="profile-display-name-input"
        label="Display name"
        value={displayName}
        onChangeText={setDisplayName}
        placeholder="Ada Lovelace"
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        maxLength={MAX_DISPLAY_NAME_LENGTH}
        error={fieldErrors.display_name}
        editable={!disabled}
      />

      <SelectField
        testID="profile-locale-input"
        label="Locale"
        value={locale}
        options={withCurrentOption(LOCALE_OPTIONS, locale)}
        onChange={setLocale}
        helperText="Country and language preference."
        error={fieldErrors.locale}
        disabled={disabled}
      />

      <SelectField
        testID="profile-timezone-input"
        label="Timezone"
        value={timezone}
        options={withCurrentOption(TIMEZONE_OPTIONS, timezone)}
        onChange={setTimezone}
        helperText="Used for your weekly summary."
        error={fieldErrors.timezone}
        disabled={disabled}
      />

      <FieldGroup label="Units" error={fieldErrors.unit_system}>
        <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>Units</Text>
        <SegmentedControl
          testID="profile-unit"
          label="Unit system"
          options={UNIT_OPTIONS}
          value={unitSystem}
          onChange={setUnitSystem}
          disabled={disabled}
        />
      </FieldGroup>

      <View style={styles.targets}>
        <View style={styles.target}>
          <TextField
            testID="profile-workout-target-input"
            label="Workouts a week"
            value={workoutTarget}
            onChangeText={setWorkoutTarget}
            keyboardType="number-pad"
            helperText={WORKOUT_TARGET.helperText}
            error={fieldErrors.weekly_workout_target}
            editable={!disabled}
          />
        </View>
        <View style={styles.target}>
          <TextField
            testID="profile-step-target-input"
            label="Steps a day"
            value={stepTarget}
            onChangeText={setStepTarget}
            keyboardType="number-pad"
            helperText={STEP_TARGET.helperText}
            error={fieldErrors.daily_step_target}
            editable={!disabled}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  shrink: {
    flexShrink: 1,
  },
  // One row, or one column when the text is too large for two.
  targets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  target: {
    flexGrow: 1,
    flexBasis: 140,
  },
});
