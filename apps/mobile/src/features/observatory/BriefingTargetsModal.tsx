import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient, upsertMyProfile } from '@/lib/api';

const SAVE_ERROR = 'Unable to save your targets. Check your connection and try again.';

// Same rule and messages as the Profile fields.
function parseTarget(text: string, min: number, max: number): number | null {
  const value = /^\d+$/.test(text.trim()) ? Number(text) : NaN;
  return value >= min && value <= max ? value : null;
}

export function BriefingTargetsModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const { colors } = useTheme();
  const { me, setMeProfile } = useAuth();
  const [workoutTarget, setWorkoutTarget] = useState(
    String(me?.profile?.weekly_workout_target ?? 4),
  );
  const [stepTarget, setStepTarget] = useState(String(me?.profile?.daily_step_target ?? 8000));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busyRef = useRef(false);

  const handleClose = () => {
    if (!busyRef.current) {
      onClose();
    }
  };

  const handleSave = async () => {
    const displayName = me?.profile?.display_name;
    if (busyRef.current || !displayName) {
      return;
    }

    const workouts = parseTarget(workoutTarget, 1, 14);
    const steps = parseTarget(stepTarget, 1000, 50000);
    setSubmitError(null);
    if (workouts === null || steps === null) {
      const errors: Record<string, string> = {};
      if (workouts === null) {
        errors.weekly_workout_target = 'Enter a whole number from 1 to 14.';
      }
      if (steps === null) {
        errors.daily_step_target = 'Enter a whole number from 1000 to 50000.';
      }
      setFieldErrors(errors);
      return;
    }

    busyRef.current = true;
    setSaving(true);
    setFieldErrors({});

    try {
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
        return;
      }

      if (result.response?.status === 401) {
        return;
      }

      const parsed = parseApiError(result.error, SAVE_ERROR);
      setFieldErrors(parsed.fieldErrors);
      setSubmitError(parsed.message);
    } catch (err) {
      setSubmitError(parseApiError(err, SAVE_ERROR).message);
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal transparent animationType="fade" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.recessed, opacity: 0.86 }]}
        />
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.cardWrapper}>
            <ObservatoryCard code="TGT.01 // TARGETS" testID="briefing-targets-modal">
              <FormField
                label="Weekly workout target"
                value={workoutTarget}
                onChangeText={setWorkoutTarget}
                monospace
                keyboardType="number-pad"
                helperText="Workouts per week, 1 to 14."
                error={fieldErrors.weekly_workout_target}
                editable={!saving}
                testID="briefing-targets-workout-input"
              />
              <FormField
                label="Daily step target"
                value={stepTarget}
                onChangeText={setStepTarget}
                monospace
                keyboardType="number-pad"
                helperText="Steps per day, 1000 to 50000."
                error={fieldErrors.daily_step_target}
                editable={!saving}
                testID="briefing-targets-step-input"
              />

              <ErrorBanner message={submitError} testID="briefing-targets-error" />

              <View style={styles.actions}>
                <Button
                  label="Cancel"
                  variant="ghost"
                  disabled={saving}
                  testID="briefing-targets-cancel-button"
                  onPress={handleClose}
                />
                <Button
                  label="Save"
                  loading={saving}
                  testID="briefing-targets-save-button"
                  onPress={() => void handleSave()}
                  style={styles.saveButton}
                />
              </View>
            </ObservatoryCard>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  cardWrapper: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 2,
  },
  saveButton: {
    flex: 1,
  },
});
