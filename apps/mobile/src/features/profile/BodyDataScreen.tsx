// Private body data editor: US-0042 AC-1 to AC-4, AC-7.
import {
  type BodyDataResponse,
  deleteMyBodyData,
  getMyBodyData,
  upsertMyBodyData,
} from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { FieldGroup } from '@/features/profile/FieldGroup';
import {
  type BodyActivityLevel,
  bodyDataToFormValues,
  type BodyFormValues,
  type BodyGoal,
  type BodySex,
  buildBodyDataRequest,
  getCurrentYearInTimezone,
  validateBodyForm,
} from '@/features/profile/body-form';
import { useTheme } from '@/features/theme/ThemeProvider';
import type { UnitSystem } from '@/features/workouts/units';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { ChipGroup, type ChipOption } from '@/ui/primitives/ChipGroup';
import { Dialog } from '@/ui/primitives/Dialog';
import { Icon, type IconName } from '@/ui/primitives/Icon';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { TextField } from '@/ui/primitives/TextField';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load your body data. Check your connection and try again.';
const SAVE_ERROR = 'Unable to save your body data. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete your body data. Check your connection and try again.';
const SAVED_MESSAGE = 'Body data saved.';
const DELETED_MESSAGE = 'Body data deleted.';

const SEX_OPTIONS: readonly ChipOption<BodySex>[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

const ACTIVITY_OPTIONS: readonly ChipOption<BodyActivityLevel>[] = [
  { value: 'sedentary', label: 'Sedentary' },
  { value: 'lightly_active', label: 'Lightly active' },
  { value: 'moderately_active', label: 'Moderately active' },
  { value: 'very_active', label: 'Very active' },
  { value: 'extra_active', label: 'Extra active' },
];

const ACTIVITY_DESCRIPTIONS: Record<BodyActivityLevel, string> = {
  sedentary: 'Little or no exercise, mostly seated.',
  lightly_active: 'Light exercise or sports 1–3 days a week.',
  moderately_active: 'Moderate exercise 3–5 days a week.',
  very_active: 'Hard exercise 6–7 days a week.',
  extra_active: 'Very hard exercise or a physical job.',
};

const GOAL_OPTIONS: readonly ChipOption<BodyGoal>[] = [
  { value: 'lose', label: 'Lose weight' },
  { value: 'maintain', label: 'Maintain' },
  { value: 'gain', label: 'Gain weight' },
];

const EMPTY_BODY: BodyDataResponse = {
  weight_kg: null,
  height_cm: null,
  birth_year: null,
  sex: null,
  activity_level: null,
  goal: null,
  updated_at: null,
};

const EMPTY_FORM: BodyFormValues = bodyDataToFormValues(EMPTY_BODY, 'metric');

function hasSavedBodyData(data: BodyDataResponse | null): boolean {
  if (!data) {
    return false;
  }
  return (
    data.weight_kg != null ||
    data.height_cm != null ||
    data.birth_year != null ||
    data.sex != null ||
    data.activity_level != null ||
    data.goal != null
  );
}

function GroupHeader({
  icon,
  label,
  canClear,
  clearTestID,
  disabled,
  onClear,
}: {
  icon: IconName;
  label: string;
  canClear: boolean;
  clearTestID: string;
  disabled: boolean;
  onClear: () => void;
}) {
  const { palette } = useTheme().firstLight;

  return (
    <View style={styles.groupHeader}>
      <Icon name={icon} size={16} color={palette.inkSecondary} />
      <Text style={[TYPE_ROLES.caption, styles.fill, { color: palette.inkSecondary }]}>{label}</Text>
      {canClear ? (
        <Button
          testID={clearTestID}
          variant="ghost"
          size="sm"
          label="Clear"
          accessibilityLabel={`Clear ${label}`}
          disabled={disabled}
          onPress={onClear}
        />
      ) : null}
    </View>
  );
}

export function BodyDataScreen() {
  const router = useRouter();
  const { me } = useAuth();
  const { palette } = useTheme().firstLight;

  const unitSystem: UnitSystem = me?.profile?.unit_system ?? 'metric';
  const timezone = me?.profile?.timezone ?? 'UTC';
  const currentYear = getCurrentYearInTimezone(timezone);

  const [savedBody, setSavedBody] = useState<BodyDataResponse | null>(null);
  const [values, setValues] = useState<BodyFormValues>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmDeleteVisible, setConfirmDeleteVisible] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    testID: 'body-data-save-success' | 'body-data-delete-success';
    text: string;
  } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const requestRef = useRef(0);
  const mutationLockRef = useRef(false);
  const dirtyRef = useRef(false);
  const unitSystemRef = useRef(unitSystem);

  useEffect(() => {
    if (statusMessage && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(statusMessage.text, { queue: true });
    }
  }, [statusMessage]);

  // Re-format displayed values when profile unit_system changes before any unsaved edits.
  useEffect(() => {
    if (unitSystemRef.current !== unitSystem) {
      unitSystemRef.current = unitSystem;
      if (loadedOnce && !dirtyRef.current) {
        setValues(bodyDataToFormValues(savedBody, unitSystem));
      }
    }
  }, [unitSystem, loadedOnce, savedBody]);

  const loadBodyData = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await getMyBodyData({ client: apiClient });
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setSavedBody(result.data);
        if (!dirtyRef.current) {
          setValues(bodyDataToFormValues(result.data, unitSystemRef.current));
        }
        setLoadError(null);
        setLoadedOnce(true);
      } else if (result.response?.status !== 401) {
        setLoadError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(loadBodyData);
    }, [loadBodyData]),
  );

  const retryLoad = () => {
    setLoadError(null);
    setLoading(true);
    void loadBodyData();
  };

  const navigateBack = () => {
    if (mutationLockRef.current) {
      return;
    }
    if (typeof router.canGoBack === 'function' ? router.canGoBack() : false) {
      router.back();
    } else {
      router.replace('/(app)/profile' as Href);
    }
  };

  const updateField = <K extends keyof BodyFormValues>(
    field: K,
    nextValue: BodyFormValues[K],
    errorKey?: string,
  ) => {
    dirtyRef.current = true;
    setStatusMessage(null);
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    if (errorKey && fieldErrors[errorKey]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[errorKey];
        return next;
      });
    }
  };

  const save = async () => {
    if (mutationLockRef.current) {
      return;
    }

    const errors = validateBodyForm(values, unitSystem, { currentYear, timezone });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setSaveError(null);
      setStatusMessage(null);
      return;
    }

    mutationLockRef.current = true;
    setSaving(true);
    setFieldErrors({});
    setSaveError(null);
    setDeleteError(null);
    setStatusMessage(null);

    const body = buildBodyDataRequest(values, unitSystem, savedBody, { currentYear, timezone });

    try {
      const result = await upsertMyBodyData({
        client: apiClient,
        body,
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        dirtyRef.current = false;
        setSavedBody(result.data);
        setValues(bodyDataToFormValues(result.data, unitSystem));
        setStatusMessage({ testID: 'body-data-save-success', text: SAVED_MESSAGE });
        return;
      }

      const parsed = parseApiError(result.error, SAVE_ERROR);
      setFieldErrors(parsed.fieldErrors);
      setSaveError(parsed.message);
    } catch (err) {
      setSaveError(parseApiError(err, SAVE_ERROR).message);
    } finally {
      mutationLockRef.current = false;
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (mutationLockRef.current) {
      return;
    }

    setConfirmDeleteVisible(false);
    mutationLockRef.current = true;
    setDeleting(true);
    setSaveError(null);
    setDeleteError(null);
    setStatusMessage(null);

    try {
      const result = await deleteMyBodyData({ client: apiClient });

      if (result.response?.status === 401) {
        return;
      }

      if (result.error || !result.response?.ok) {
        setDeleteError(parseApiError(result.error, DELETE_ERROR).message);
        return;
      }

      requestRef.current += 1;
      dirtyRef.current = false;
      setSavedBody(EMPTY_BODY);
      setValues(bodyDataToFormValues(EMPTY_BODY, unitSystem));
      setFieldErrors({});
      setStatusMessage({ testID: 'body-data-delete-success', text: DELETED_MESSAGE });
    } catch (err) {
      setDeleteError(parseApiError(err, DELETE_ERROR).message);
    } finally {
      mutationLockRef.current = false;
      setDeleting(false);
    }
  };

  const busy = saving || deleting;
  const hasSavedBody = loadedOnce && hasSavedBodyData(savedBody);
  const secondaryText = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  return (
    <Screen testID="body-data-screen">
      <View style={styles.header}>
        <IconButton
          testID="body-data-back"
          icon="back"
          label="Back to profile"
          disabled={busy}
          onPress={navigateBack}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.title, styles.fill, { color: palette.ink }]}
        >
          Body Data
        </Text>
      </View>

      <LoadError testID="body-data-load-error" message={loadError} onRetry={retryLoad} />

      {loading && !loadedOnce ? (
        <SkeletonGroup
          testID="body-data-loading"
          label="Loading body data"
          style={styles.skeleton}
        >
          <Skeleton width="85%" height={40} />
          <Skeleton height={76} />
          <Skeleton height={76} />
          <Skeleton height={76} />
          <Skeleton height={52} radius="pill" />
        </SkeletonGroup>
      ) : loadedOnce ? (
        <View style={styles.form}>
          <View testID="body-data-privacy-note" style={styles.notice}>
            <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
              Private to you: only you can view or update your body data, and it is never shared or
              returned elsewhere. Elumia uses it only to suggest daily nutrition targets and
              estimate workout calories burned.
            </Text>
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
              Every field is optional and can be cleared at any time. Saving changes does not modify
              your existing nutrition targets.
            </Text>
          </View>

          <TextField
            testID="body-weight-input"
            label={unitSystem === 'imperial' ? 'Weight (lb)' : 'Weight (kg)'}
            placeholder={unitSystem === 'imperial' ? '154.3' : '70.0'}
            helperText={
              unitSystem === 'imperial'
                ? 'Optional · 44.1–771.6 lb (1 decimal max)'
                : 'Optional · 20.00–350.00 kg (2 decimals max)'
            }
            keyboardType="decimal-pad"
            clearable
            value={values.weight}
            onChangeText={(text) => updateField('weight', text, 'weight_kg')}
            error={fieldErrors.weight_kg}
            editable={!busy}
          />

          {unitSystem === 'imperial' ? (
            <FieldGroup testID="body-height-group" label="Height" error={fieldErrors.height_cm}>
              <View style={styles.heightRow}>
                <View style={styles.heightCell}>
                  <TextField
                    testID="body-height-ft-input"
                    label="Height (ft)"
                    placeholder="5"
                    keyboardType="number-pad"
                    clearable
                    value={values.heightFeet}
                    onChangeText={(text) => updateField('heightFeet', text, 'height_cm')}
                    editable={!busy}
                  />
                </View>
                <View style={styles.heightCell}>
                  <TextField
                    testID="body-height-in-input"
                    label="Height (in)"
                    placeholder="9"
                    keyboardType="decimal-pad"
                    clearable
                    value={values.heightInches}
                    onChangeText={(text) => updateField('heightInches', text, 'height_cm')}
                    editable={!busy}
                  />
                </View>
              </View>
              <Text style={secondaryText}>Optional · 3 ft 3.4 in to 8 ft 2.4 in</Text>
            </FieldGroup>
          ) : (
            <TextField
              testID="body-height-cm-input"
              label="Height (cm)"
              placeholder="175.0"
              helperText="Optional · 100.0–250.0 cm (1 decimal max)"
              keyboardType="decimal-pad"
              clearable
              value={values.heightMetric}
              onChangeText={(text) => updateField('heightMetric', text, 'height_cm')}
              error={fieldErrors.height_cm}
              editable={!busy}
            />
          )}

          <TextField
            testID="body-birth-year-input"
            label="Birth year"
            placeholder="1990"
            helperText={`Optional · 1900–${currentYear}`}
            keyboardType="number-pad"
            maxLength={4}
            clearable
            value={values.birthYear}
            onChangeText={(text) => updateField('birthYear', text, 'birth_year')}
            error={fieldErrors.birth_year}
            editable={!busy}
          />

          <FieldGroup testID="body-sex-group" label="Sex" error={fieldErrors.sex}>
            <GroupHeader
              icon="me"
              label="Sex"
              canClear={values.sex !== null}
              clearTestID="body-sex-clear"
              disabled={busy}
              onClear={() => updateField('sex', null, 'sex')}
            />
            <ChipGroup
              testID="body-sex"
              label="Sex"
              options={SEX_OPTIONS}
              value={values.sex ?? ('' as BodySex)}
              onChange={(next) => updateField('sex', next, 'sex')}
              disabled={busy}
            />
            <Text style={secondaryText}>
              Optional · Leave empty or choose Prefer not to say to average the male and female
              formulas.
            </Text>
          </FieldGroup>

          <FieldGroup
            testID="body-activity-group"
            label="Activity level"
            error={fieldErrors.activity_level}
          >
            <GroupHeader
              icon="steps"
              label="Activity level"
              canClear={values.activityLevel !== null}
              clearTestID="body-activity-clear"
              disabled={busy}
              onClear={() => updateField('activityLevel', null, 'activity_level')}
            />
            <ChipGroup
              testID="body-activity"
              label="Activity level"
              options={ACTIVITY_OPTIONS}
              value={values.activityLevel ?? ('' as BodyActivityLevel)}
              onChange={(next) => updateField('activityLevel', next, 'activity_level')}
              disabled={busy}
            />
            {values.activityLevel ? (
              <Text testID="body-activity-description" style={secondaryText}>
                {ACTIVITY_DESCRIPTIONS[values.activityLevel]}
              </Text>
            ) : null}
            <Text testID="body-activity-note" style={secondaryText}>
              Activity level already includes regular workouts — workout calorie estimates are never
              added to daily targets.
            </Text>
          </FieldGroup>

          <FieldGroup testID="body-goal-group" label="Goal" error={fieldErrors.goal}>
            <GroupHeader
              icon="targets"
              label="Goal"
              canClear={values.goal !== null}
              clearTestID="body-goal-clear"
              disabled={busy}
              onClear={() => updateField('goal', null, 'goal')}
            />
            <ChipGroup
              testID="body-goal"
              label="Goal"
              options={GOAL_OPTIONS}
              value={values.goal ?? ('' as BodyGoal)}
              onChange={(next) => updateField('goal', next, 'goal')}
              disabled={busy}
            />
            <Text style={secondaryText}>
              Optional · Lose weight (−500 kcal), maintain, or gain weight (+300 kcal).
            </Text>
          </FieldGroup>

          <LoadError testID="body-data-save-error" message={saveError} onRetry={() => void save()} />
          <LoadError
            testID="body-data-delete-error"
            message={deleteError}
            onRetry={() => void confirmDelete()}
          />

          <View
            collapsable={false}
            role="status"
            aria-live="polite"
            style={!statusMessage && styles.outOfFlow}
          >
            {statusMessage ? (
              <Text
                testID={statusMessage.testID}
                style={[TYPE_ROLES.body, { color: palette.ink }]}
              >
                {statusMessage.text}
              </Text>
            ) : null}
          </View>

          <Button
            testID="body-data-save-button"
            label="Save changes"
            size="lg"
            loading={saving}
            disabled={deleting}
            onPress={() => void save()}
          />

          {hasSavedBody ? (
            <Button
              testID="body-data-delete-button"
              variant="danger"
              label="Delete all body data"
              loading={deleting}
              disabled={saving}
              onPress={() => {
                setDeleteError(null);
                setConfirmDeleteVisible(true);
              }}
            />
          ) : null}
        </View>
      ) : null}

      <Dialog
        testID="body-data-delete-dialog"
        visible={confirmDeleteVisible && hasSavedBody}
        title="Delete all body data?"
        message="This deletes all saved body data in one step and leaves your saved nutrition targets untouched."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        onCancel={() => setConfirmDeleteVisible(false)}
        onConfirm={() => void confirmDelete()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  fill: {
    flex: 1,
    flexShrink: 1,
  },
  skeleton: {
    gap: SPACING.lg,
  },
  form: {
    gap: SPACING.lg,
  },
  notice: {
    gap: SPACING.xs,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  heightRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  heightCell: {
    flexGrow: 1,
    flexBasis: 120,
  },
  outOfFlow: {
    position: 'absolute',
  },
});
