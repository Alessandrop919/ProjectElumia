// First Light exercise block of the workout logger: US-0033 AC-5, AC-12; US-0007 AC-2 to AC-4.
import { type ReactNode, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { starPath } from '@/ui/celestial/geometry';
import { Button } from '@/ui/primitives/Button';
import { Icon } from '@/ui/primitives/Icon';
import { IconButton } from '@/ui/primitives/IconButton';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { MAX_CAPPED_FONT_SCALE, TYPE_ROLES } from '@/ui/tokens/typography';

import { ExerciseArtwork } from './ExerciseArtwork';
import { getDistanceUnitLabel, getWeightUnitLabel, type UnitSystem } from './units';
import {
  type EditableExerciseBlock,
  type EditableSetRow,
  isWeightMissing,
  summarizeBlock,
} from './workout-form';

export type WorkoutSetField =
  | 'repsInput'
  | 'weightInput'
  | 'durationInput'
  | 'distanceInput'
  | 'rpeInput';

/** Ticking sets off during a live workout. Without it the set number is plain text. */
export interface SetCheckOff {
  completedSetIds: readonly string[];
  currentSetId: string | null;
  onToggle: (setId: string) => void;
  /** Shown under that set, such as the rest timer. */
  renderBelowSet?: (setId: string) => ReactNode;
}

export interface WorkoutExerciseBlockProps {
  block: EditableExerciseBlock;
  /** Position in the workout, from 0; it numbers the `testID` values. */
  index: number;
  blockCount: number;
  unitSystem: UnitSystem;
  /** Locks every control, such as while saving. */
  disabled?: boolean;
  /** Error message per set `localId`. */
  setErrors?: Readonly<Record<string, string>>;
  /** For a workout started from a template: flags weighted sets left without a weight. */
  warnMissingWeight?: boolean;
  checkOff?: SetCheckOff;
  /** `false` leaves only the header, with a summary of the sets. */
  expanded?: boolean;
  /** Makes the header the control that collapses and expands the exercise. */
  onToggle?: () => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onToggleRpe: () => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onChangeSet: (setId: string, field: WorkoutSetField, value: string) => void;
}

interface Column {
  field: WorkoutSetField;
  id: string;
  header: string;
  /** Ends the accessible name of the input. */
  label: string;
  placeholder: string;
  keyboardType: TextInputProps['keyboardType'];
}

function columnsFor(block: EditableExerciseBlock, unitSystem: UnitSystem): Column[] {
  const weightUnit = getWeightUnitLabel(unitSystem);
  const distanceUnit = getDistanceUnitLabel(unitSystem);
  const columns: Column[] =
    block.modality === 'strength'
      ? [
          {
            field: 'repsInput',
            id: 'reps',
            header: 'Reps',
            label: 'reps',
            placeholder: '10',
            keyboardType: 'number-pad',
          },
          {
            field: 'weightInput',
            id: 'weight',
            header: weightUnit,
            label: `weight in ${weightUnit}`,
            placeholder: 'BW',
            keyboardType: 'decimal-pad',
          },
        ]
      : [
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
            header: distanceUnit,
            label: `distance in ${distanceUnit}`,
            placeholder: '0',
            keyboardType: 'decimal-pad',
          },
        ];
  if (block.showRpe) {
    columns.push({
      field: 'rpeInput',
      id: 'rpe',
      header: 'RPE',
      label: 'RPE',
      placeholder: '8.5',
      keyboardType: 'decimal-pad',
    });
  }
  return columns;
}

function accessibleName(block: EditableExerciseBlock, set: EditableSetRow, setIndex: number, column: Column) {
  const name = `${block.exerciseName} set ${setIndex + 1} ${column.label}`;
  return column.field === 'repsInput' && set.repsHint ? `${name}, target ${set.repsHint}` : name;
}

export function WorkoutExerciseBlock({
  block,
  index,
  blockCount,
  unitSystem,
  disabled = false,
  setErrors = {},
  warnMissingWeight = false,
  checkOff,
  expanded = true,
  onToggle,
  onMove,
  onRemove,
  onToggleRpe,
  onAddSet,
  onRemoveSet,
  onChangeSet,
}: WorkoutExerciseBlockProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  const { fontScale } = useWindowDimensions();
  const { focusVisible, focusProps } = useFocusVisible();
  const summary = expanded ? '' : summarizeBlock(block, unitSystem);
  // Large text does not fit in columns: each input takes its own line, under its own name.
  const stacked = fontScale > MAX_CAPPED_FONT_SCALE;
  const columns = columnsFor(block, unitSystem);
  const needsWeight =
    warnMissingWeight &&
    block.modality === 'strength' &&
    block.equipment !== 'bodyweight' &&
    block.equipment !== 'none';
  // As a button, the set number is never narrower than a touch target.
  const setNumberWidth = {
    width: Math.max(SPACING.xxxl * fontScale, checkOff ? MIN_TOUCH_TARGET : 0),
  };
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

      {/* Collapsed, the warning of any set stays in sight under the header (US-0005 AC-13). */}
      {!expanded && needsWeight && block.sets.some((set) => isWeightMissing(set.weightInput)) ? (
        <WeightWarning testID={`block-${index}-weight-warning`} />
      ) : null}

      {expanded ? (
        <>
          {stacked ? null : (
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

          {block.sets.map((set, setIndex) => {
            const setError = setErrors[set.localId];
            const prefix = `block-${index}-set-${setIndex}`;
            const errorId = `${set.localId}-error`;

            return (
              <View key={set.localId} style={styles.set}>
                <View style={styles.row}>
                  {checkOff ? (
                    <View style={[styles.checkCell, setNumberWidth]}>
                      <SetCheck
                        testID={`${prefix}-check`}
                        name={`${block.exerciseName} set ${setIndex + 1}`}
                        number={setIndex + 1}
                        checked={checkOff.completedSetIds.includes(set.localId)}
                        current={checkOff.currentSetId === set.localId}
                        disabled={disabled}
                        onPress={() => checkOff.onToggle(set.localId)}
                      />
                    </View>
                  ) : (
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
                  )}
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
                          accessibilityLabel={accessibleName(block, set, setIndex, column)}
                          value={set[column.field]}
                          onChangeText={(text) => onChangeSet(set.localId, column.field, text)}
                          keyboardType={column.keyboardType}
                          placeholder={
                            column.field === 'repsInput'
                              ? (set.repsHint ?? column.placeholder)
                              : column.placeholder
                          }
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
                {needsWeight && isWeightMissing(set.weightInput) ? (
                  <WeightWarning testID={`${prefix}-weight-warning`} />
                ) : null}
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
                {checkOff?.renderBelowSet?.(set.localId)}
              </View>
            );
          })}

          <View style={styles.footer}>
            <Button
              testID={`block-${index}-add-set`}
              label="+ Add set"
              accessibilityLabel={`Add set to ${block.exerciseName}`}
              variant="ghost"
              size="sm"
              disabled={disabled}
              onPress={onAddSet}
            />
            <RpeToggle
              testID={`block-${index}-rpe-toggle`}
              accessibilityLabel={`Toggle RPE for ${block.exerciseName}`}
              checked={block.showRpe}
              disabled={disabled}
              onPress={onToggleRpe}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

/** Warnings have no color of their own: ink with an icon. */
function WeightWarning({ testID }: { testID: string }) {
  const { palette } = useTheme().firstLight;

  return (
    <View style={styles.warning}>
      <Icon name="lift" size={16} color={palette.ink} />
      <Text testID={testID} style={[TYPE_ROLES.caption, styles.warningText, { color: palette.ink }]}>
        Weight not entered
      </Text>
    </View>
  );
}

/** A pill switch, lit when on; the RPE column it shows says the same without color. */
function RpeToggle({
  testID,
  accessibilityLabel,
  checked,
  disabled,
  onPress,
}: {
  testID: string;
  accessibilityLabel: string;
  checked: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      {...focusProps}
      style={styles.toggleTouch}
    >
      <View
        style={[
          styles.toggle,
          {
            backgroundColor: checked ? palette.cta : 'transparent',
            borderColor: checked ? palette.cta : derived.lineStrong,
          },
          focusVisible && focusRing(palette.ink),
          disabled && styles.disabled,
        ]}
      >
        <Text style={[TYPE_ROLES.caption, { color: checked ? palette.onCta : palette.ink }]}>
          RPE
        </Text>
      </View>
    </Pressable>
  );
}

const STAR_PATH = starPath(10);

/**
 * The set number while open, a star once completed. The current set has a thicker outline, so no
 * state is told by color alone.
 */
function SetCheck({
  testID,
  name,
  number,
  checked,
  current,
  disabled,
  onPress,
}: {
  testID: string;
  name: string;
  number: number;
  checked: boolean;
  current: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { palette, spectrum } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const isCurrent = current && !checked;
  // react-native-web presses a checkbox with Enter but not with Space.
  // Typed loosely: React Native types a DOM-shaped `onKeyDown` differently.
  const webProps: object | undefined =
    Platform.OS === 'web'
      ? {
          onKeyDown: (event: { key: string; repeat?: boolean; preventDefault: () => void }) => {
            if (event.key !== ' ' || disabled) return;
            event.preventDefault();
            if (!event.repeat) onPress();
          },
        }
      : undefined;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={isCurrent ? `${name}, current set` : name}
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      {...focusProps}
      {...webProps}
      style={styles.check}
    >
      <View
        style={[
          styles.checkCircle,
          { borderColor: isCurrent ? spectrum.effort : palette.controlBorder },
          isCurrent && styles.currentOutline,
          // A star needs no ring around it.
          checked && styles.noOutline,
          focusVisible && focusRing(palette.ink),
          disabled && styles.disabled,
        ]}
      >
        {checked ? (
          <Svg width={28} height={28} viewBox="-12 -12 24 24">
            <Circle r={11} fill={palette.ink} opacity={0.16} />
            <Path d={STAR_PATH} fill={palette.ink} />
          </Svg>
        ) : (
          <Text style={[TYPE_ROLES.value, { color: palette.ink }]}>{number}</Text>
        )}
      </View>
    </Pressable>
  );
}

// shortcut: a copy of the input in `TemplateExerciseBlock`; make it a primitive at a third user.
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
  checkCell: {
    alignItems: 'center',
  },
  // Grows with large text, never under the touch target.
  check: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    ...NO_OUTLINE,
  },
  checkCircle: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.pill,
  },
  currentOutline: {
    borderWidth: 2,
  },
  noOutline: {
    borderColor: 'transparent',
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
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  warningText: {
    flexShrink: 1,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  toggleTouch: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    ...NO_OUTLINE,
  },
  toggle: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.pill,
    borderWidth: LINE_WIDTH,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
});
