// The sheet that edits the two weekly targets of the briefing: US-0031 AC-8.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { parseTarget, STEP_TARGET, WORKOUT_TARGET } from '@/features/profile/targets';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient, upsertMyProfile } from '@/lib/api';
import { type ParsedApiError, parseApiError } from '@/lib/api-error';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { TextField } from '@/ui/primitives/TextField';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const SAVE_ERROR = 'Unable to save your targets. Check your connection and try again.';

interface Targets {
  weekly_workout_target?: number | null;
  daily_step_target?: number | null;
}

interface TargetsFormProps {
  visible: boolean;
  onClose: () => void;
  /** The stored targets, read at each opening. */
  saved?: Targets | null;
  /** Gets two valid targets. Resolves with the failure to show, or null when there is none. */
  save: (workouts: number, steps: number) => Promise<ParsedApiError | null>;
}

const startForm = (saved: Targets | null | undefined) => ({
  workouts: String(saved?.weekly_workout_target ?? WORKOUT_TARGET.fallback),
  steps: String(saved?.daily_step_target ?? STEP_TARGET.fallback),
  fieldErrors: {} as Record<string, string>,
  message: null as string | null,
});

/** The form on its sheet, with no account behind it: the kit shows it this way. */
export function TargetsFormSheet({ visible, onClose, saved, save }: TargetsFormProps) {
  const { spectrum } = useTheme().firstLight;
  const [form, setForm] = useState(() => startForm(saved));
  const [saving, setSaving] = useState(false);
  const busyRef = useRef(false);

  // The content can stay mounted between two openings, so each one starts over here.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setForm(startForm(saved));
    }
  }

  // Web announces the `alert` below; native has no equivalent that covers a newly shown view.
  useEffect(() => {
    if (form.message && Platform.OS !== 'web') {
      AccessibilityInfo.announceForAccessibility(form.message);
    }
  }, [form.message]);

  const handleCancel = () => {
    if (!busyRef.current) {
      onClose();
    }
  };

  const handleSave = async () => {
    if (busyRef.current) {
      return;
    }

    const workouts = parseTarget(form.workouts, WORKOUT_TARGET);
    const steps = parseTarget(form.steps, STEP_TARGET);
    const fieldErrors: Record<string, string> = {};
    if (workouts === null) {
      fieldErrors.weekly_workout_target = WORKOUT_TARGET.errorText;
    }
    if (steps === null) {
      fieldErrors.daily_step_target = STEP_TARGET.errorText;
    }
    setForm((current) => ({ ...current, fieldErrors, message: null }));
    if (workouts === null || steps === null) {
      return;
    }

    busyRef.current = true;
    setSaving(true);
    let failure: ParsedApiError | null;
    try {
      failure = await save(workouts, steps);
    } catch (err) {
      failure = parseApiError(err, SAVE_ERROR);
    }
    if (failure) {
      const { fieldErrors: rejected, message } = failure;
      setForm((current) => ({ ...current, fieldErrors: rejected, message }));
    }
    busyRef.current = false;
    setSaving(false);
  };

  return (
    <BottomSheet
      testID="briefing-targets-modal"
      visible={visible}
      label="Targets"
      onClose={onClose}
      dismissible={!saving}
    >
      <TextField
        testID="briefing-targets-workout-input"
        label="Weekly workout target"
        keyboardType="number-pad"
        helperText={WORKOUT_TARGET.helperText}
        error={form.fieldErrors.weekly_workout_target}
        editable={!saving}
        value={form.workouts}
        onChangeText={(workouts) => setForm((current) => ({ ...current, workouts }))}
      />
      <TextField
        testID="briefing-targets-step-input"
        label="Daily step target"
        keyboardType="number-pad"
        helperText={STEP_TARGET.helperText}
        error={form.fieldErrors.daily_step_target}
        editable={!saving}
        value={form.steps}
        onChangeText={(steps) => setForm((current) => ({ ...current, steps }))}
      />

      {form.message ? (
        <Text
          role="alert"
          testID="briefing-targets-error"
          style={[TYPE_ROLES.body, { color: spectrum.dangerText }]}
        >
          {form.message}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <Button
          testID="briefing-targets-cancel-button"
          variant="secondary"
          label="Cancel"
          disabled={saving}
          onPress={handleCancel}
        />
        <Button
          testID="briefing-targets-save-button"
          label="Save"
          loading={saving}
          onPress={() => void handleSave()}
          style={styles.save}
        />
      </View>
    </BottomSheet>
  );
}

export interface BriefingTargetsSheetProps {
  visible: boolean;
  /** `Cancel`, or a dismissal of the sheet: set `visible` to false. */
  onClose: () => void;
  /** The profile holds the new targets: set `visible` to false and reload the week. */
  onSaved: () => void;
}

export function BriefingTargetsSheet({ visible, onClose, onSaved }: BriefingTargetsSheetProps) {
  const { me, setMeProfile } = useAuth();

  const save = async (workouts: number, steps: number) => {
    const displayName = me?.profile?.display_name;
    if (!displayName) {
      return null;
    }

    const result = await upsertMyProfile({
      client: apiClient,
      body: {
        display_name: displayName,
        weekly_workout_target: workouts,
        daily_step_target: steps,
      },
    });
    if (result.data) {
      setMeProfile(result.data);
      onSaved();
      return null;
    }
    // A 401 signs the user out (`lib/api.ts`), so it has no message here.
    return result.response?.status === 401 ? null : parseApiError(result.error, SAVE_ERROR);
  };

  return (
    <TargetsFormSheet
      visible={visible}
      onClose={onClose}
      saved={me?.profile}
      save={save}
    />
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  save: {
    flex: 1,
  },
});
