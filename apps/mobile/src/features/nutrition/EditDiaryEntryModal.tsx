import type { NutritionDiaryEntryResponse } from '@elumia/api-client';
import { deleteNutritionDiaryEntry, updateNutritionDiaryEntry } from '@elumia/api-client';
import { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import {
  computeScaledTotals,
  formatKcalValue,
  formatMacroValue,
  MEAL_SLOTS,
  type MealSlot,
  parseQuantityGrams,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

const UPDATE_ERROR = 'Unable to update diary entry. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete diary entry. Check your connection and try again.';

export interface EditDiaryEntryModalProps {
  visible: boolean;
  entry: NutritionDiaryEntryResponse | null;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

interface EditDiaryEntrySheetProps {
  entry: NutritionDiaryEntryResponse;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

function EditDiaryEntrySheet({
  entry,
  onClose,
  onSaved,
  onDeleted,
}: EditDiaryEntrySheetProps) {
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';

  const [quantityInput, setQuantityInput] = useState(String(entry.quantity_g));
  const [mealSlot, setMealSlot] = useState<MealSlot>(entry.meal_slot);
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const busyRef = useRef(false);

  const parsedQuantity = useMemo(() => parseQuantityGrams(quantityInput), [quantityInput]);
  const previewTotals = useMemo(() => {
    if (parsedQuantity === null) {
      return null;
    }
    return computeScaledTotals(entry, parsedQuantity);
  }, [entry, parsedQuantity]);

  const busy = saving || deleting;
  const sourceBadge = entry.source_type === 'custom' ? '[custom]' : '[off]';

  const handleSave = async () => {
    if (busyRef.current) {
      return;
    }

    const parsed = parseQuantityGrams(quantityInput);
    if (parsed === null) {
      setQuantityError('Enter a quantity between 0.1 and 5,000 g.');
      setSubmitError(null);
      return;
    }

    busyRef.current = true;
    setSaving(true);
    setQuantityError(null);
    setSubmitError(null);

    try {
      const result = await updateNutritionDiaryEntry({
        client: apiClient,
        path: { entry_id: entry.id },
        body: {
          quantity_g: parsed,
          meal_slot: mealSlot,
        },
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        onSaved();
        return;
      }

      const parsedErr = parseApiError(result.error, UPDATE_ERROR);
      if (parsedErr.fieldErrors.quantity_g) {
        setQuantityError(parsedErr.fieldErrors.quantity_g);
      }
      setSubmitError(parsedErr.message);
    } catch (err) {
      setSubmitError(parseApiError(err, UPDATE_ERROR).message);
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (busyRef.current) {
      return;
    }

    busyRef.current = true;
    setDeleting(true);
    setSubmitError(null);

    try {
      const result = await deleteNutritionDiaryEntry({
        client: apiClient,
        path: { entry_id: entry.id },
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.response?.ok) {
        onDeleted();
        return;
      }

      setSubmitError(parseApiError(result.error, DELETE_ERROR).message);
    } catch (err) {
      setSubmitError(parseApiError(err, DELETE_ERROR).message);
    } finally {
      busyRef.current = false;
      setDeleting(false);
    }
  };

  return (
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
          <ObservatoryCard
            code="ENT.01 // EDIT ENTRY"
            telemetry={sourceBadge}
            testID="edit-diary-entry-modal"
          >
            <View style={styles.foodHeader}>
              <Text
                testID="edit-entry-food-name"
                style={[styles.foodName, { color: colors.inkPrimary }]}
              >
                {entry.food_name}
              </Text>
              {entry.brand ? (
                <Text style={[styles.foodBrand, { color: colors.inkSecondary }]}>
                  {entry.brand}
                </Text>
              ) : null}
            </View>

            <View
              testID="edit-entry-preview"
              style={[
                styles.previewGrid,
                {
                  borderColor: colors.hairline,
                  backgroundColor: colors.surface,
                },
              ]}
            >
              {[
                {
                  key: 'kcal',
                  label: 'KCAL',
                  value: previewTotals ? formatKcalValue(previewTotals.calories_kcal) : '—',
                },
                {
                  key: 'protein',
                  label: 'PROTEIN',
                  value: previewTotals ? `${formatMacroValue(previewTotals.protein_g)}g` : '—',
                },
                {
                  key: 'carbs',
                  label: 'CARBS',
                  value: previewTotals ? `${formatMacroValue(previewTotals.carbs_g)}g` : '—',
                },
                {
                  key: 'fat',
                  label: 'FAT',
                  value: previewTotals ? `${formatMacroValue(previewTotals.fat_g)}g` : '—',
                },
              ].map((cell, index) => (
                <View
                  key={cell.key}
                  style={[
                    styles.previewCell,
                    index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.hairline },
                  ]}
                >
                  <Text style={[styles.previewLabel, { color: colors.inkMuted }]}>{cell.label}</Text>
                  <Text
                    testID={`edit-entry-preview-${cell.key}`}
                    style={[styles.previewValue, { color: colors.inkPrimary }]}
                    numberOfLines={1}
                  >
                    {cell.value}
                  </Text>
                </View>
              ))}
            </View>

            <FormField
              label="Quantity"
              variant="boxed"
              unit="g"
              monospace
              keyboardType="decimal-pad"
              placeholder="100"
              helperText="0.1–5,000 g (dot or comma)"
              value={quantityInput}
              onChangeText={(text) => {
                setQuantityInput(text);
                if (quantityError) {
                  setQuantityError(null);
                }
              }}
              error={quantityError}
              editable={!busy}
              testID="edit-entry-quantity-input"
            />

            <View style={styles.slotGroup}>
              <Text style={[styles.slotGroupLabel, { color: colors.inkSecondary }]}>Meal Slot</Text>
              <View style={styles.slotOptions}>
                {MEAL_SLOTS.map((slotMeta) => {
                  const selected = mealSlot === slotMeta.id;
                  return (
                    <Pressable
                      key={slotMeta.id}
                      accessibilityRole="radio"
                      accessibilityLabel={slotMeta.label}
                      accessibilityState={{ selected, disabled: busy }}
                      disabled={busy}
                      onPress={() => setMealSlot(slotMeta.id)}
                      testID={`edit-entry-slot-${slotMeta.id}`}
                      style={({ pressed }) => [
                        styles.slotChip,
                        {
                          borderColor: selected ? colors.brandAmber : colors.hairline,
                          backgroundColor: selected
                            ? colors.brandAmberTint
                            : pressed
                              ? colors.elevated
                              : colors.surface,
                        },
                        busy && styles.disabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.slotChipText,
                          {
                            color: selected
                              ? isDark
                                ? colors.brandAmber
                                : colors.inkPrimary
                              : colors.inkSecondary,
                          },
                        ]}
                      >
                        {slotMeta.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <ErrorBanner message={submitError} testID="edit-entry-error" />

            <View style={styles.actions}>
              <Button
                label="Cancel"
                variant="ghost"
                disabled={busy}
                testID="edit-entry-cancel-button"
                onPress={onClose}
              />
              <Button
                label="Save"
                loading={saving}
                disabled={deleting}
                testID="edit-entry-save-button"
                onPress={() => void handleSave()}
                style={styles.saveButton}
              />
            </View>

            <Button
              label="Delete Entry"
              variant="danger"
              size="sm"
              loading={deleting}
              disabled={saving}
              testID="edit-entry-delete-button"
              onPress={() => void handleDelete()}
            />
          </ObservatoryCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function EditDiaryEntryModal({
  visible,
  entry,
  onClose,
  onSaved,
  onDeleted,
}: EditDiaryEntryModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible && entry ? (
        <EditDiaryEntrySheet
          key={`${entry.id}:${entry.updated_at}`}
          entry={entry}
          onClose={onClose}
          onSaved={onSaved}
          onDeleted={onDeleted}
        />
      ) : null}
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
  foodHeader: {
    gap: 2,
  },
  foodName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  foodBrand: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  previewGrid: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  previewCell: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 2,
  },
  previewLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.6,
    ...TABULAR_NUMS,
  },
  previewValue: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  slotGroup: {
    gap: 6,
  },
  slotGroupLabel: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  slotOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotChip: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  slotChipText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 2,
  },
  saveButton: {
    flex: 1,
  },
  disabled: {
    opacity: 0.55,
  },
});
