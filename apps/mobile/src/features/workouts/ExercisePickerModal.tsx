import type { ExerciseResponse, ExerciseWriteRequest } from '@elumia/api-client';
import { createExercise, listExercises } from '@elumia/api-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SelectField } from '@/components/SelectField';
import { TelemetryTag } from '@/components/TelemetryTag';
import type { SelectOption } from '@/features/profile/preferences';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS, type ThemeColors } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

import { ExerciseArtworkThumbnail } from './exercise-artwork';

export interface ExercisePickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectExercise: (exercise: ExerciseResponse) => void;
  testID?: string;
}

type Modality = ExerciseWriteRequest['modality'];
type MuscleGroup = ExerciseWriteRequest['muscle_group'];
type Equipment = ExerciseWriteRequest['equipment'];

interface ExerciseSection {
  key: string;
  title: string;
  data: ExerciseResponse[];
}

export const MUSCLE_GROUP_SECTIONS: readonly { key: MuscleGroup; label: string }[] = [
  { key: 'chest', label: 'CHEST' },
  { key: 'back', label: 'BACK' },
  { key: 'legs', label: 'LEGS' },
  { key: 'shoulders', label: 'SHOULDERS' },
  { key: 'arms', label: 'ARMS' },
  { key: 'core', label: 'CORE' },
  { key: 'full_body', label: 'FULL BODY' },
  { key: 'cardio', label: 'CARDIO' },
] as const;

export const MUSCLE_GROUP_OPTIONS: readonly SelectOption<MuscleGroup>[] = [
  { value: 'chest', label: 'Chest', code: 'CHEST' },
  { value: 'back', label: 'Back', code: 'BACK' },
  { value: 'legs', label: 'Legs', code: 'LEGS' },
  { value: 'shoulders', label: 'Shoulders', code: 'SHOULDERS' },
  { value: 'arms', label: 'Arms', code: 'ARMS' },
  { value: 'core', label: 'Core', code: 'CORE' },
  { value: 'full_body', label: 'Full Body', code: 'FULL BODY' },
  { value: 'cardio', label: 'Cardio', code: 'CARDIO' },
] as const;

export const EQUIPMENT_OPTIONS: readonly SelectOption<Equipment>[] = [
  { value: 'barbell', label: 'Barbell', code: 'BARBELL' },
  { value: 'dumbbell', label: 'Dumbbell', code: 'DUMBBELL' },
  { value: 'machine', label: 'Machine', code: 'MACHINE' },
  { value: 'cable', label: 'Cable', code: 'CABLE' },
  { value: 'bodyweight', label: 'Bodyweight', code: 'BODYWEIGHT' },
  { value: 'kettlebell', label: 'Kettlebell', code: 'KETTLEBELL' },
  { value: 'band', label: 'Band', code: 'BAND' },
  { value: 'cardio_machine', label: 'Cardio Machine', code: 'CARDIO MACHINE' },
  { value: 'none', label: 'None', code: 'NONE' },
  { value: 'other', label: 'Other', code: 'OTHER' },
] as const;

export function formatEquipmentLabel(equipment: Equipment): string {
  return EQUIPMENT_OPTIONS.find((item) => item.value === equipment)?.label ?? equipment;
}

export function formatMuscleGroupLabel(group: MuscleGroup): string {
  return MUSCLE_GROUP_OPTIONS.find((item) => item.value === group)?.code ?? group;
}

// Not the chart series palette: its brandAmber equals accentPrimary in Umbra and Solstice.
// shortcut: 6 colors for 8 groups (Full Body repeats Chest, Cardio repeats Back), add tokens to the Design System if two same-colored groups need telling apart
export function getMuscleGroupColor(colors: ThemeColors, group: MuscleGroup): string {
  const palette = [
    colors.accentPrimary,
    colors.accentSecondary,
    colors.warn,
    colors.inkPrimary,
    colors.inkMuted,
    colors.inkSecondary,
  ];
  return palette[
    MUSCLE_GROUP_SECTIONS.findIndex((section) => section.key === group) % palette.length
  ];
}

export function ExercisePickerModal({
  visible,
  onClose,
  onSelectExercise,
  testID = 'exercise-picker-modal',
}: ExercisePickerModalProps) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {visible ? (
        <ExercisePickerModalContent
          onClose={onClose}
          onSelectExercise={onSelectExercise}
          testID={testID}
        />
      ) : null}
    </Modal>
  );
}

function ExercisePickerModalContent({
  onClose,
  onSelectExercise,
  testID,
}: Omit<ExercisePickerModalProps, 'visible'> & { testID: string }) {
  const { colors } = useTheme();
  const [exercises, setExercises] = useState<ExerciseResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customModality, setCustomModality] = useState<Modality>('strength');
  const [customMuscleGroup, setCustomMuscleGroup] = useState<MuscleGroup>('chest');
  const [customEquipment, setCustomEquipment] = useState<Equipment>('dumbbell');
  const [customNameError, setCustomNameError] = useState<string | null>(null);
  const [customBannerError, setCustomBannerError] = useState<string | null>(null);
  const [creatingCustom, setCreatingCustom] = useState(false);

  const createInFlightRef = useRef(false);

  const loadExercisesRequest = useCallback(async (isCancelled: () => boolean = () => false) => {
    try {
      const result = await listExercises({ client: apiClient });
      if (isCancelled()) {
        return;
      }
      if (result.data) {
        setExercises(result.data);
        return;
      }
      if (result.response?.status === 401) {
        return;
      }
      const parsed = parseApiError(
        result.error,
        'Unable to load exercises. Check your connection and try again.',
      );
      setLoadError(parsed.message);
    } catch (err) {
      if (isCancelled()) {
        return;
      }
      const parsed = parseApiError(
        err,
        'Unable to load exercises. Check your connection and try again.',
      );
      setLoadError(parsed.message);
    } finally {
      if (!isCancelled()) {
        setLoading(false);
      }
    }
  }, []);

  const handleRetryLoad = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    void loadExercisesRequest();
  }, [loadExercisesRequest]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => loadExercisesRequest(() => cancelled));
    return () => {
      cancelled = true;
    };
  }, [loadExercisesRequest]);

  const sections = useMemo<ExerciseSection[]>(() => {
    const query = search.trim().toLowerCase();
    const filtered = query
      ? exercises.filter(
          (item) =>
            item.name.toLowerCase().includes(query) ||
            item.muscle_group.toLowerCase().includes(query) ||
            item.equipment.toLowerCase().includes(query),
        )
      : exercises;

    const result: ExerciseSection[] = [];
    for (const group of MUSCLE_GROUP_SECTIONS) {
      const items = filtered.filter((ex) => !ex.is_custom && ex.muscle_group === group.key);
      if (items.length > 0) {
        result.push({ key: group.key, title: group.label, data: items });
      }
    }

    const customItems = filtered.filter((ex) => ex.is_custom);
    if (customItems.length > 0) {
      result.push({ key: 'custom', title: 'CUSTOM', data: customItems });
    }

    return result;
  }, [exercises, search]);

  const handleSelectModality = (nextModality: Modality) => {
    setCustomModality(nextModality);
    if (nextModality === 'cardio') {
      setCustomMuscleGroup('cardio');
      setCustomEquipment('cardio_machine');
    } else if (customMuscleGroup === 'cardio') {
      setCustomMuscleGroup('chest');
      setCustomEquipment('dumbbell');
    }
  };

  const handleCreateCustom = async () => {
    if (createInFlightRef.current) {
      return;
    }

    const trimmedName = customName.trim();
    if (!trimmedName) {
      setCustomNameError('Enter an exercise name.');
      return;
    }
    if (trimmedName.length > 80) {
      setCustomNameError('Exercise name must be 80 characters or fewer.');
      return;
    }

    setCustomNameError(null);
    setCustomBannerError(null);
    createInFlightRef.current = true;
    setCreatingCustom(true);

    try {
      const result = await createExercise({
        client: apiClient,
        body: {
          name: trimmedName,
          modality: customModality,
          muscle_group: customMuscleGroup,
          equipment: customEquipment,
        },
      });

      if (result.data) {
        const created = result.data;
        setExercises((prev) => [created, ...prev]);
        onSelectExercise(created);
        onClose();
        return;
      }

      if (result.response?.status === 401) {
        return;
      }

      const parsed = parseApiError(
        result.error,
        'Unable to create custom exercise. Please try again.',
      );
      if (parsed.fieldErrors.name) {
        setCustomNameError(parsed.fieldErrors.name);
      }
      setCustomBannerError(parsed.message);
    } catch (err) {
      const parsed = parseApiError(
        err,
        'Unable to create custom exercise. Please try again.',
      );
      setCustomBannerError(parsed.message);
    } finally {
      createInFlightRef.current = false;
      setCreatingCustom(false);
    }
  };

  return (
    <SafeAreaView
      testID={testID}
      style={[styles.safeArea, { backgroundColor: colors.void }]}
    >
        <View style={styles.column}>
          <View style={[styles.topBar, { borderBottomColor: colors.hairline }]}>
            <View style={styles.titleBlock}>
              <Text style={[styles.kicker, { color: colors.inkMuted }]}>
                CATALOG // SELECT EXERCISE
              </Text>
              <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
                Add Exercise
              </Text>
            </View>

            <View style={styles.topBarActions}>
              <Button
                label={showCustomForm ? 'Browse' : '+ Custom'}
                variant="secondary"
                size="sm"
                testID="exercise-picker-custom-toggle"
                disabled={creatingCustom}
                onPress={() => {
                  setCustomBannerError(null);
                  setCustomNameError(null);
                  setShowCustomForm((prev) => !prev);
                }}
              />
              <Button
                label="Close"
                variant="ghost"
                size="sm"
                testID="exercise-picker-close"
                disabled={creatingCustom}
                onPress={onClose}
              />
            </View>
          </View>

          {showCustomForm ? (
            <ScrollView
              contentContainerStyle={styles.customFormScroll}
              keyboardShouldPersistTaps="handled"
            >
              <ObservatoryCard
                code="NEW // CUSTOM EXERCISE"
                telemetry={customModality.toUpperCase()}
                testID="custom-exercise-form-card"
              >
                {customBannerError ? (
                  <ErrorBanner
                    message={customBannerError}
                    testID="custom-exercise-error-banner"
                    onDismiss={() => setCustomBannerError(null)}
                  />
                ) : null}

                <FormField
                  label="Exercise Name"
                  value={customName}
                  onChangeText={(text) => {
                    setCustomName(text);
                    if (customNameError) {
                      setCustomNameError(null);
                    }
                  }}
                  placeholder="e.g. Zercher Squat"
                  autoCapitalize="words"
                  maxLength={80}
                  editable={!creatingCustom}
                  error={customNameError}
                  testID="custom-exercise-name-input"
                />

                <SegmentedControl<Modality>
                  label="Modality"
                  value={customModality}
                  onChange={handleSelectModality}
                  disabled={creatingCustom}
                  testID="custom-exercise-modality"
                  options={[
                    { value: 'strength', label: 'Strength' },
                    { value: 'cardio', label: 'Cardio' },
                  ]}
                />

                <SelectField<MuscleGroup>
                  label="Muscle Group"
                  value={customMuscleGroup}
                  options={MUSCLE_GROUP_OPTIONS}
                  onChange={setCustomMuscleGroup}
                  disabled={creatingCustom}
                  testID="custom-exercise-muscle-group"
                />

                <SelectField<Equipment>
                  label="Equipment"
                  value={customEquipment}
                  options={EQUIPMENT_OPTIONS}
                  onChange={setCustomEquipment}
                  disabled={creatingCustom}
                  testID="custom-exercise-equipment"
                />

                <View style={styles.customFormActions}>
                  <Button
                    label="Cancel"
                    variant="ghost"
                    size="sm"
                    disabled={creatingCustom}
                    testID="custom-exercise-cancel-button"
                    onPress={() => {
                      setCustomNameError(null);
                      setCustomBannerError(null);
                      setShowCustomForm(false);
                    }}
                    style={styles.actionFlex}
                  />
                  <Button
                    label="Create & Add"
                    variant="primary"
                    size="sm"
                    loading={creatingCustom}
                    disabled={creatingCustom}
                    testID="custom-exercise-submit-button"
                    onPress={() => void handleCreateCustom()}
                    style={styles.actionFlex}
                  />
                </View>
              </ObservatoryCard>
            </ScrollView>
          ) : (
            <>
              <View style={styles.searchContainer}>
                <FormField
                  label="Search Catalog"
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Filter by name, muscle, or equipment..."
                  testID="exercise-picker-search"
                />
              </View>

              {loadError ? (
                <View style={styles.statePadding}>
                  <ErrorBanner
                    message={loadError}
                    onRetry={handleRetryLoad}
                    testID="exercise-picker-error"
                  />
                </View>
              ) : null}

              {loading && exercises.length === 0 ? (
                <View style={styles.loadingState} testID="exercise-picker-loading">
                  <ActivityIndicator size="small" color={colors.brandAmber} />
                  <Text style={[styles.loadingText, { color: colors.inkSecondary }]}>
                    SYNCING EXERCISE CATALOG...
                  </Text>
                </View>
              ) : (
                <SectionList
                  sections={sections}
                  keyExtractor={(item) => item.id}
                  keyboardShouldPersistTaps="handled"
                  stickySectionHeadersEnabled={false}
                  contentContainerStyle={styles.listContent}
                  testID="exercise-picker-list"
                  renderSectionHeader={({ section }) => (
                    <View
                      testID={`exercise-picker-section-${section.key}`}
                      style={[
                        styles.sectionHeader,
                        {
                          backgroundColor: colors.void,
                          borderBottomColor: colors.hairline,
                        },
                      ]}
                    >
                      <Text style={[styles.sectionTitle, { color: colors.brandAmber }]}>
                        {`${section.title} // ${section.data.length}`}
                      </Text>
                    </View>
                  )}
                  renderItem={({ item }) => {
                    const accentColor = getMuscleGroupColor(colors, item.muscle_group);
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Select ${item.name}`}
                        testID={`exercise-picker-item-${item.slug ?? item.id}`}
                        onPress={() => {
                          onSelectExercise(item);
                          onClose();
                        }}
                        style={({ pressed }) => [
                          styles.exerciseRow,
                          {
                            backgroundColor: pressed ? colors.elevated : colors.surface,
                            borderColor: colors.hairline,
                          },
                        ]}
                      >
                        <ExerciseArtworkThumbnail
                          slug={item.slug}
                          muscleGroup={item.muscle_group}
                          equipment={item.equipment}
                          accentColor={accentColor}
                          size={38}
                          testID={`exercise-picker-thumb-${item.slug ?? item.id}`}
                        />

                        <View style={styles.exerciseMeta}>
                          <Text
                            numberOfLines={1}
                            style={[styles.exerciseName, { color: colors.inkPrimary }]}
                          >
                            {item.name}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[styles.exerciseSub, { color: colors.inkMuted }]}
                          >
                            {`${formatMuscleGroupLabel(item.muscle_group)} · ${formatEquipmentLabel(item.equipment)}`}
                          </Text>
                        </View>

                        {item.is_custom ? (
                          <TelemetryTag value="custom" tone="accent" />
                        ) : null}
                      </Pressable>
                    );
                  }}
                  ListEmptyComponent={
                    !loading && !loadError ? (
                      <View style={styles.emptyState} testID="exercise-picker-empty">
                        <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
                          No matching exercises
                        </Text>
                        <Text style={[styles.emptyBody, { color: colors.inkSecondary }]}>
                          Try another search term or create a custom exercise.
                        </Text>
                        <Button
                          label="+ Create Custom Exercise"
                          variant="secondary"
                          size="sm"
                          onPress={() => {
                            setCustomName(search.trim());
                            setShowCustomForm(true);
                          }}
                        />
                      </View>
                    ) : undefined
                  }
                />
              )}
            </>
          )}
        </View>
      </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  kicker: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 18,
    lineHeight: 24,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  statePadding: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
  },
  loadingText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 8,
  },
  sectionHeader: {
    paddingTop: 12,
    paddingBottom: 6,
    borderBottomWidth: 1,
    marginBottom: 4,
  },
  sectionTitle: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
    ...TABULAR_NUMS,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  exerciseMeta: {
    flex: 1,
    gap: 2,
  },
  exerciseName: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 14,
    lineHeight: 18,
  },
  exerciseSub: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  emptyState: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 32,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  emptyBody: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  customFormScroll: {
    padding: 16,
    paddingBottom: 32,
  },
  customFormActions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
  },
  actionFlex: {
    flex: 1,
  },
});
