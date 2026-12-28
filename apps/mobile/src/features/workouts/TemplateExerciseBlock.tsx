// First Light exercise block of the template editor: US-0033 AC-7, AC-12.
import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
} from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Icon } from '@/ui/primitives/Icon';
import { IconButton } from '@/ui/primitives/IconButton';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { MAX_CAPPED_FONT_SCALE, TYPE_ROLES } from '@/ui/tokens/typography';

import { ExerciseArtwork } from './ExerciseArtwork';
import type { EditableExerciseBlock, SetInputField } from './template-form';
import { getDistanceUnitLabel, parseDecimalInput, type UnitSystem } from './units';
import { summarizeBlock } from './workout-form';

export interface TemplateExerciseBlockProps {
  block: EditableExerciseBlock;
  /** Position in the template, from 0; it numbers the `testID` values. */
  index: number;
  blockCount: number;
  unitSystem: UnitSystem;
  /** Locks every control, such as while saving. */
  disabled?: boolean;
  /** Error message per set `localId`. */
  setErrors?: Readonly<Record<string, string>>;
  /** Error of the whole exercise. */
  error?: string | null;
  /** `false` leaves only the header, with a summary of the targets, and the exercise error. */
  expanded?: boolean;
  /** Makes the header the control that collapses and expands the exercise. */
  onToggle?: () => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onChangeSet: (setId: string, field: SetInputField, value: string) => void;
}

interface Column {
  field: SetInputField;
  id: string;
  header: string;
  /** Ends the accessible name of each input. */
  label: string;
  placeholder: string;
  keyboardType: TextInputProps['keyboardType'];
}

const STRENGTH_COLUMNS: readonly Column[] = [
  {
    field: 'repsMinInput',
    id: 'reps',
    header: 'Reps',
    label: 'reps',
    placeholder: '8',
    keyboardType: 'number-pad',
  },
  {
    field: 'repsMaxInput',
    id: 'reps-max',
    header: 'Max',
    label: 'maximum reps, optional',
    placeholder: '—',
    keyboardType: 'number-pad',
  },
];

function cardioColumns(unitSystem: UnitSystem): readonly Column[] {
  return [
    {
      field: 'durationInput',
      id: 'duration',
      header: 'Min:sec',
      label: 'duration, minutes and seconds',
      placeholder: '25:00',
      keyboardType: 'numbers-and-punctuation',
    },
    {
      field: 'distanceInput',
      id: 'distance',
      header: getDistanceUnitLabel(unitSystem),
      label: `distance in ${getDistanceUnitLabel(unitSystem)}`,
      placeholder: '0',
      keyboardType: 'decimal-pad',
    },
  ];
}

/** `4 × 8`, `4 × 8-12`, or `25:00 · 5 km`; empty when no set has a target. */
function summarizeTargets(
  { modality, sets }: EditableExerciseBlock,
  unitSystem: UnitSystem,
): string {
  if (modality === 'cardio') {
    return summarizeBlock(
      { modality, sets: sets.map((set) => ({ ...set, repsInput: '', weightInput: '', rpeInput: '' })) },
      unitSystem,
    );
  }
  // One range over both ends of every target. Empty, unreadable, and zero values are left out.
  const reps = sets
    .flatMap((set) => [set.repsMinInput, set.repsMaxInput])
    .map((input) => parseDecimalInput(input) ?? 0)
    .filter((value) => value > 0);
  if (reps.length === 0) {
    return '';
  }
  const min = Math.min(...reps);
  const max = Math.max(...reps);
  return `${sets.length} × ${min === max ? min : `${min}-${max}`}`;
}

export function TemplateExerciseBlock({
  block,
  index,
  blockCount,
  unitSystem,
  disabled = false,
  setErrors = {},
  error,
  expanded = true,
  onToggle,
  onMove,
  onRemove,
  onAddSet,
  onRemoveSet,
  onChangeSet,
}: TemplateExerciseBlockProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  const { fontScale } = useWindowDimensions();
  const { focusVisible, focusProps } = useFocusVisible();
  const summary = expanded ? '' : summarizeTargets(block, unitSystem);
  // Large text does not fit in columns: each input takes its own line, under its own name.
  const stacked = fontScale > MAX_CAPPED_FONT_SCALE;
  const columns = block.modality === 'strength' ? STRENGTH_COLUMNS : cardioColumns(unitSystem);
  const setNumberWidth = { width: SPACING.xxxl * fontScale };
  const headerStyle = [TYPE_ROLES.micro, { color: palette.inkSecondary }];
  const errorStyle = [TYPE_ROLES.caption, { color: spectrum.dangerText }];
  const identityStyle = [styles.identity, { flexBasis: 180 * fontScale }];
  const identity = (
    <>
      <ExerciseArtwork
        testID={`block-${index}-thumb`}
        slug={block.exerciseSlug}
        muscleGroup={block.muscleGroup}
        equipment={block.equipment}
      />
      <View style={styles.title}>
        <Text
          accessibilityRole="header"
          testID={`block-${index}-exercise-name`}
          style={[TYPE_ROLES.heading, { color: palette.ink }]}
        >
          {block.exerciseName}
        </Text>
        <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
          {`${block.modality === 'strength' ? 'Strength' : 'Cardio'} · ${block.sets.length} ${
            block.sets.length === 1 ? 'set' : 'sets'
          }`}
        </Text>
        {summary ? (
          <Text
            testID={`block-${index}-summary`}
            style={[TYPE_ROLES.caption, { color: palette.ink }]}
          >
            {summary}
          </Text>
        ) : null}
      </View>
    </>
  );

  return (
    <View testID={`workout-block-${index}`} style={[styles.block, { borderColor: derived.line }]}>
      <View style={styles.header}>
        {onToggle ? (
          // Collapsing changes no value, so it stays available while the rest is locked.
          <Pressable
            testID={`block-${index}-toggle`}
            accessibilityRole="button"
            aria-expanded={expanded}
            onPress={onToggle}
            {...focusProps}
            style={({ pressed }) => [
              identityStyle,
              styles.toggleHeader,
              pressed && { backgroundColor: derived.pressed },
              focusVisible && focusRing(palette.ink),
            ]}
          >
            {identity}
            <Icon name={expanded ? 'down' : 'next'} size={20} color={palette.ink} />
          </Pressable>
        ) : (
          <View style={identityStyle}>{identity}</View>
        )}

        <View style={styles.actions}>
          {/* There is no "up" icon: the round button is turned half a circle. */}
          <View style={styles.flipped}>
            <IconButton
              testID={`block-${index}-move-up`}
              icon="down"
              label={`Move ${block.exerciseName} up`}
              disabled={disabled || index === 0}
              onPress={() => onMove(-1)}
            />
          </View>
          <IconButton
            testID={`block-${index}-move-down`}
            icon="down"
            label={`Move ${block.exerciseName} down`}
            disabled={disabled || index === blockCount - 1}
            onPress={() => onMove(1)}
          />
          <IconButton
            testID={`block-${index}-remove`}
            icon="close"
            label={`Remove ${block.exerciseName}`}
            disabled={disabled}
            onPress={onRemove}
          />
        </View>
      </View>

      {!expanded || stacked ? null : (
        // Each input says its own name, so the column titles are for the eye only.
        <View style={styles.row} aria-hidden>
          <Text style={[headerStyle, styles.centered, setNumberWidth]}>Set</Text>
          <View style={styles.cells}>
            {columns.map((column) => (
              <Text key={column.id} style={[headerStyle, styles.centered, styles.column]}>
                {column.header}
              </Text>
            ))}
          </View>
          <View style={styles.removeSpace} />
        </View>
      )}

      {(expanded ? block.sets : []).map((set, setIndex) => {
        const setError = setErrors[set.localId];
        const prefix = `block-${index}-set-${setIndex}`;
        const errorId = `${set.localId}-error`;

        return (
          <View key={set.localId} style={styles.set}>
            <View style={styles.row}>
              <Text
                style={[
                  TYPE_ROLES.value,
                  styles.centered,
                  setNumberWidth,
                  { color: palette.inkSecondary },
                ]}
              >
                {setIndex + 1}
              </Text>
              <View style={[styles.cells, stacked && styles.stacked]}>
                {columns.map((column) => (
                  <View key={column.id} style={!stacked && styles.column}>
                    {stacked ? (
                      <Text style={headerStyle} aria-hidden>
                        {column.header}
                      </Text>
                    ) : null}
                    <SetInput
                      testID={`${prefix}-${column.id}`}
                      accessibilityLabel={`${block.exerciseName} set ${setIndex + 1} ${column.label}`}
                      value={set[column.field]}
                      onChangeText={(text) => onChangeSet(set.localId, column.field, text)}
                      keyboardType={column.keyboardType}
                      placeholder={column.placeholder}
                      editable={!disabled}
                      error={setError}
                      errorId={errorId}
                    />
                  </View>
                ))}
              </View>
              <IconButton
                testID={`${prefix}-remove`}
                icon="close"
                label={`Remove set ${setIndex + 1} from ${block.exerciseName}`}
                disabled={disabled || block.sets.length === 1}
                onPress={() => onRemoveSet(set.localId)}
              />
            </View>
            {setError ? (
              <Text
                id={errorId}
                accessibilityRole="alert"
                testID={`${prefix}-error`}
                style={errorStyle}
              >
                {setError}
              </Text>
            ) : null}
          </View>
        );
      })}

      {/* Outside the collapsible part: the exercise error stays in sight. */}
      {error ? (
        <Text accessibilityRole="alert" testID={`block-${index}-error`} style={errorStyle}>
          {error}
        </Text>
      ) : null}

      {expanded ? (
        <View style={styles.addSet}>
          <Button
            testID={`block-${index}-add-set`}
            label="+ Add set"
            accessibilityLabel={`Add set to ${block.exerciseName}`}
            variant="ghost"
            size="sm"
            disabled={disabled}
            onPress={onAddSet}
          />
        </View>
      ) : null}
    </View>
  );
}

/** `TextField` without its visible label and message: the row has one of each for its inputs. */
function SetInput({
  error,
  errorId,
  editable,
  ...inputProps
}: Pick<
  TextInputProps,
  | 'testID'
  | 'accessibilityLabel'
  | 'value'
  | 'onChangeText'
  | 'keyboardType'
  | 'placeholder'
  | 'editable'
> & { error?: string; errorId: string }) {
  const { palette, spectrum } = useTheme().firstLight;
  const [focused, setFocused] = useState(false);
  // The line height is left out: a text input does not center its text with one on iOS.
  const { lineHeight: _, ...inputType } = TYPE_ROLES.value;
  // Only web reads these two; native reads `accessibilityHint`.
  const webLink = { 'aria-describedby': error ? errorId : undefined, 'aria-invalid': Boolean(error) };

  return (
    <TextInput
      {...inputProps}
      {...webLink}
      accessibilityHint={error}
      aria-disabled={!editable}
      editable={editable}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      placeholderTextColor={palette.inkSecondary}
      style={[
        inputType,
        styles.input,
        { color: palette.ink, borderColor: error ? spectrum.danger : palette.controlBorder },
        focused && focusRing(palette.ink),
        !editable && styles.disabled,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  block: {
    gap: SPACING.sm,
    paddingVertical: SPACING.lg,
    borderTopWidth: LINE_WIDTH,
  },
  // The actions go under the name when there is no room beside it.
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
  },
  identity: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  title: {
    flex: 1,
  },
  toggleHeader: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  flipped: {
    transform: [{ rotate: '180deg' }],
  },
  set: {
    gap: SPACING.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  centered: {
    textAlign: 'center',
  },
  cells: {
    flex: 1,
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  stacked: {
    flexDirection: 'column',
  },
  column: {
    flex: 1,
    // Lets the input shrink on web.
    minWidth: 0,
  },
  removeSpace: {
    width: MIN_TOUCH_TARGET,
  },
  input: {
    width: '100%',
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    textAlign: 'center',
    ...NO_OUTLINE,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
  addSet: {
    alignItems: 'flex-start',
  },
});
