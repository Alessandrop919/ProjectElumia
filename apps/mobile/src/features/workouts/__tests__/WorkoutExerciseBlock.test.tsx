import type { WorkoutSessionCreateRequest } from '@elumia/api-client';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';

import type { UnitSystem } from '../units';
import {
  type EditableExerciseBlock,
  type EditableSetRow,
  nextLocalId,
  validateWorkout,
} from '../workout-form';
import { WorkoutExerciseBlock } from '../WorkoutExerciseBlock';

const row = (values: Partial<EditableSetRow> = {}): EditableSetRow => ({
  localId: nextLocalId(),
  repsInput: '',
  weightInput: '',
  durationInput: '',
  distanceInput: '',
  rpeInput: '',
  ...values,
});

function block(
  name: string,
  sets: EditableSetRow[],
  values: Partial<EditableExerciseBlock> = {},
): EditableExerciseBlock {
  return {
    localId: nextLocalId(),
    exerciseId: name,
    exerciseSlug: null,
    exerciseName: name,
    modality: 'strength',
    muscleGroup: 'chest',
    equipment: 'barbell',
    showRpe: false,
    sets,
    ...values,
  };
}

const bench = (
  sets = [row({ repsInput: '8', weightInput: '60' })],
  values: Partial<EditableExerciseBlock> = {},
) => block('Bench press', sets, values);
const run = (sets = [row({ durationInput: '25:00' })]) =>
  block('Run', sets, { modality: 'cardio', muscleGroup: 'cardio', equipment: 'cardio_machine' });

const payload = jest.fn<void, [WorkoutSessionCreateRequest | null]>();

/** Holds the form state as the editor does, and validates on `Check`. */
function Harness({
  initial,
  unitSystem = 'metric',
  disabled,
  warnMissingWeight,
  collapsible,
}: {
  initial: EditableExerciseBlock[];
  /** Keeps which exercises are open, as the editor will. */
  collapsible?: boolean;
  unitSystem?: UnitSystem;
  disabled?: boolean;
  warnMissingWeight?: boolean;
}) {
  const [blocks, setBlocks] = useState(initial);
  const [closed, setClosed] = useState<string[]>([]);
  const [setErrors, setSetErrors] = useState<Record<string, string>>({});
  const update = (id: string, change: (item: EditableExerciseBlock) => EditableExerciseBlock) =>
    setBlocks((prev) => prev.map((item) => (item.localId === id ? change(item) : item)));

  return (
    <ThemeProvider>
      {blocks.map((item, index) => (
        <WorkoutExerciseBlock
          key={item.localId}
          block={item}
          index={index}
          blockCount={blocks.length}
          unitSystem={unitSystem}
          disabled={disabled}
          setErrors={setErrors}
          warnMissingWeight={warnMissingWeight}
          expanded={!closed.includes(item.localId)}
          onToggle={
            collapsible
              ? () =>
                  setClosed((prev) =>
                    prev.includes(item.localId)
                      ? prev.filter((id) => id !== item.localId)
                      : [...prev, item.localId],
                  )
              : undefined
          }
          onMove={(direction) =>
            setBlocks((prev) => {
              const next = [...prev];
              const [moved] = next.splice(index, 1);
              next.splice(index + direction, 0, moved);
              return next;
            })
          }
          onRemove={() => setBlocks((prev) => prev.filter((other) => other !== item))}
          onToggleRpe={() =>
            update(item.localId, (value) => ({ ...value, showRpe: !value.showRpe }))
          }
          onAddSet={() =>
            update(item.localId, (value) => ({
              ...value,
              sets: [...value.sets, { ...value.sets[value.sets.length - 1], localId: nextLocalId() }],
            }))
          }
          onRemoveSet={(id) =>
            update(item.localId, (value) => ({
              ...value,
              sets: value.sets.filter((set) => set.localId !== id),
            }))
          }
          onChangeSet={(id, field, text) =>
            update(item.localId, (value) => ({
              ...value,
              sets: value.sets.map((set) => (set.localId === id ? { ...set, [field]: text } : set)),
            }))
          }
        />
      ))}
      <ReactNative.Text
        testID="check"
        onPress={() => {
          const next = validateWorkout(
            {
              title: 'Push day',
              dateInput: '',
              timeInput: '',
              performedAtTouched: false,
              durationMinutesInput: '',
              notes: '',
              blocks,
            },
            unitSystem,
          );
          payload(next.payload);
          setSetErrors(next.setErrors);
        }}
      >
        Check
      </ReactNative.Text>
    </ThemeProvider>
  );
}

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const type = (testID: string, text: string) =>
  fireEvent.changeText(screen.getByTestId(testID), text);
const names = () =>
  screen.getAllByTestId(/^block-\d-exercise-name$/).map((node) => node.props.children);

describe('WorkoutExerciseBlock', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('names the exercise, its inputs, and its actions', async () => {
    await render(<Harness initial={[bench()]} />);

    expect(screen.getByRole('header', { name: 'Bench press' })).toBeTruthy();
    expect(screen.getByText('Strength · 1 set')).toBeTruthy();
    expect(screen.getByLabelText('Bench press set 1 reps')).toHaveProp('value', '8');
    expect(screen.getByLabelText('Bench press set 1 weight in kg')).toHaveProp('value', '60');
    expect(screen.queryByTestId('block-0-set-0-rpe')).toBeNull();
    for (const name of [
      'Move Bench press up',
      'Move Bench press down',
      'Remove Bench press',
      'Remove set 1 from Bench press',
      'Add set to Bench press',
    ]) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
  });

  it.each([
    ['metric', 'km'],
    ['imperial', 'mi'],
  ] as const)('shows and names the cardio inputs with %s distance', async (unitSystem, unit) => {
    await render(<Harness initial={[run()]} unitSystem={unitSystem} />);

    expect(screen.getByText(unit, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByLabelText('Run set 1 duration, minutes and seconds')).toHaveProp(
      'value',
      '25:00',
    );
    expect(screen.getByLabelText(`Run set 1 distance in ${unit}`)).toBeTruthy();
    expect(screen.queryByTestId('block-0-set-0-reps')).toBeNull();
  });

  it('shows the repetition hint as placeholder and in the input name', async () => {
    await render(<Harness initial={[bench([row({ repsHint: '6-8' }), row()])]} />);

    expect(screen.getByLabelText('Bench press set 1 reps, target 6-8')).toHaveProp(
      'placeholder',
      '6-8',
    );
    expect(screen.getByTestId('block-0-set-1-reps')).toHaveProp('placeholder', '10');
  });

  it('turns the RPE column on and off and keeps its value', async () => {
    await render(<Harness initial={[bench()]} />);
    const toggle = screen.getByRole('switch', { name: 'Toggle RPE for Bench press' });
    expect(toggle).not.toBeChecked();

    await press('block-0-rpe-toggle');
    expect(screen.getByTestId('block-0-rpe-toggle')).toBeChecked();
    await type('block-0-set-0-rpe', '8.5');
    await press('block-0-rpe-toggle');
    expect(screen.queryByTestId('block-0-set-0-rpe')).toBeNull();
    await press('block-0-rpe-toggle');
    expect(screen.getByLabelText('Bench press set 1 RPE')).toHaveProp('value', '8.5');
  });

  it('adds sets and removes all but the only one', async () => {
    await render(<Harness initial={[bench()]} />);
    expect(screen.getByTestId('block-0-set-0-remove')).toBeDisabled();

    await press('block-0-add-set');
    await type('block-0-set-1-reps', '6');
    expect(screen.getByText('Strength · 2 sets')).toBeTruthy();

    await press('block-0-set-0-remove');
    expect(screen.getByTestId('block-0-set-0-reps')).toHaveProp('value', '6');
    expect(screen.queryByTestId('block-0-set-1-reps')).toBeNull();
  });

  it('reorders between the ends and removes an exercise', async () => {
    await render(<Harness initial={[bench(), run()]} />);
    expect(screen.getByTestId('block-0-move-up')).toBeDisabled();
    expect(screen.getByTestId('block-1-move-down')).toBeDisabled();

    await press('block-0-move-down');
    expect(names()).toEqual(['Run', 'Bench press']);
    await press('block-1-move-up');
    expect(names()).toEqual(['Bench press', 'Run']);
    await press('block-1-remove');
    expect(names()).toEqual(['Bench press']);
  });

  it('locks every control while disabled', async () => {
    await render(<Harness initial={[bench([row(), row()]), run()]} disabled />);

    for (const id of ['move-down', 'remove', 'add-set', 'rpe-toggle', 'set-0-remove']) {
      expect(screen.getByTestId(`block-0-${id}`)).toBeDisabled();
    }
    expect(screen.getByTestId('block-1-move-up')).toBeDisabled();
    expect(screen.getByTestId('block-0-set-0-reps')).toHaveProp('editable', false);
  });

  it.each(['', '  ', '0', '0.0', '0,0'])('warns that the weight %j is missing', async (weight) => {
    await render(<Harness initial={[bench([row({ weightInput: weight })])]} warnMissingWeight />);

    expect(screen.getByTestId('block-0-set-0-weight-warning')).toHaveTextContent(
      'Weight not entered',
    );
  });

  it.each([
    ['an entered weight', bench([row({ weightInput: '0.1' })]), true],
    ['a bodyweight exercise', bench([row()], { equipment: 'bodyweight' }), true],
    ['an exercise without equipment', bench([row()], { equipment: 'none' }), true],
    ['a cardio exercise', run(), true],
    ['a workout without a template', bench([row()]), false],
  ])('does not warn about %s', async (_case, item, warnMissingWeight) => {
    await render(<Harness initial={[item]} warnMissingWeight={warnMissingWeight} />);

    expect(screen.queryByText('Weight not entered')).toBeNull();
  });

  it('puts the inputs one under the other, each named, at large text sizes', async () => {
    jest
      .spyOn(ReactNative, 'useWindowDimensions')
      .mockReturnValue({ width: 320, height: 640, scale: 2, fontScale: 2 });
    await render(<Harness initial={[bench([row(), row()])]} />);

    expect(screen.queryByText('Set', { includeHiddenElements: true })).toBeNull();
    expect(screen.getAllByText('Reps', { includeHiddenElements: true })).toHaveLength(2);
  });

  const strength = (values: Partial<EditableSetRow>) =>
    bench([row({ repsInput: '8', ...values })], { showRpe: true });

  it.each([
    ['metric', { repsInput: '1' }],
    ['metric', { repsInput: '1000' }],
    ['metric', { weightInput: '' }],
    ['metric', { weightInput: '0' }],
    ['metric', { weightInput: '2000' }],
    ['imperial', { weightInput: '4409.2' }],
    ['metric', { rpeInput: '1' }],
    ['metric', { rpeInput: '10' }],
  ] as const)('accepts the %s strength set %j', async (unitSystem, values) => {
    await render(<Harness initial={[strength(values)]} unitSystem={unitSystem} />);
    await press('check');

    expect(screen.queryByRole('alert')).toBeNull();
    expect(payload).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Push day' }));
  });

  const REPS = 'Reps must be a whole number from 1 to 1000.';
  const RPE = 'RPE must be between 1.0 and 10.0 in 0.5 steps.';

  it.each([
    ['metric', { repsInput: '0' }, REPS],
    ['metric', { repsInput: '1001' }, REPS],
    ['metric', { repsInput: '1.5' }, REPS],
    ['metric', { weightInput: '-0.1' }, 'Enter a valid KG value (0 or blank for BW).'],
    ['metric', { weightInput: '2000.1' }, 'Weight cannot exceed 2000 kg.'],
    ['imperial', { weightInput: '4409.3' }, 'Weight cannot exceed 2000 kg.'],
    ['metric', { rpeInput: '0.5' }, RPE],
    ['metric', { rpeInput: '10.5' }, RPE],
    ['metric', { rpeInput: '7.3' }, RPE],
  ] as const)('shows the error of the %s strength set %j', async (unitSystem, values, message) => {
    await render(<Harness initial={[strength(values)]} unitSystem={unitSystem} />);
    await press('check');

    expect(screen.getByTestId('block-0-set-0-error')).toHaveTextContent(message);
    const input = screen.getByTestId('block-0-set-0-reps');
    expect(input).toHaveProp('accessibilityHint', message);
    expect(screen.getByTestId('block-0-set-0-error')).toHaveProp(
      'id',
      input.props['aria-describedby'],
    );
    expect(payload).toHaveBeenLastCalledWith(null);
  });

  it.each([
    [{ durationInput: '0:01' }],
    [{ durationInput: '24:00:00' }],
    [{ durationInput: '25:00', distanceInput: '0' }],
    [{ durationInput: '25:00', distanceInput: '1000' }],
  ])('accepts the cardio set %j', async (values) => {
    await render(<Harness initial={[run([row(values)])]} />);
    await press('check');

    expect(screen.queryByRole('alert')).toBeNull();
    expect(payload).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Push day' }));
  });

  const DURATION = 'Duration must use MM:SS or H:MM:SS (1s..24h).';

  it.each([
    [{ durationInput: '0:00' }, DURATION],
    [{ durationInput: '24:00:01' }, DURATION],
    [
      { durationInput: '25:00', distanceInput: '-0.1' },
      'Enter a valid KM value (0 or blank for duration-only).',
    ],
    [{ durationInput: '25:00', distanceInput: '1000.1' }, 'Distance cannot exceed 1000 km.'],
  ])('shows the error of the cardio set %j', async (values, message) => {
    await render(<Harness initial={[run([row(values)])]} />);
    await press('check');

    expect(screen.getByTestId('block-0-set-0-error')).toHaveTextContent(message);
    expect(payload).toHaveBeenLastCalledWith(null);
  });
});

describe('WorkoutExerciseBlock collapse', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  const toggle = (name: string, expanded: boolean) =>
    screen.queryByRole('button', { name: new RegExp(`^${name}`), expanded });

  it('stays expanded, with no control, without the new props', async () => {
    await render(<Harness initial={[bench()]} />);

    expect(screen.queryByTestId('block-0-toggle')).toBeNull();
    expect(screen.queryByTestId('block-0-summary')).toBeNull();
    expect(screen.getByTestId('block-0-set-0-reps')).toBeTruthy();
  });

  it('tells the exercise name and whether it is expanded, and keeps typed values', async () => {
    await render(<Harness initial={[bench()]} collapsible />);
    expect(toggle('Bench press', true)).toBeTruthy();
    expect(screen.queryByTestId('block-0-summary')).toBeNull();
    await type('block-0-set-0-reps', '5');

    await press('block-0-toggle');

    expect(toggle('Bench press', false)).toBeTruthy();
    expect(screen.getByTestId('block-0-exercise-name')).toHaveTextContent('Bench press');
    expect(screen.getByText('Strength · 1 set')).toBeTruthy();
    expect(screen.getByTestId('block-0-summary')).toHaveTextContent('1 × 5 · 60 kg');
    for (const id of ['set-0-reps', 'set-0-remove', 'add-set', 'rpe-toggle']) {
      expect(screen.queryByTestId(`block-0-${id}`)).toBeNull();
    }
    expect(screen.queryByText('Set', { includeHiddenElements: true })).toBeNull();

    await press('block-0-toggle');

    expect(toggle('Bench press', true)).toBeTruthy();
    expect(screen.getByTestId('block-0-set-0-reps')).toHaveProp('value', '5');
    expect(screen.getByTestId('block-0-set-0-weight')).toHaveProp('value', '60');
  });

  it('opens each exercise on its own and keeps the arrows and remove available', async () => {
    await render(<Harness initial={[bench(), run()]} collapsible />);
    await press('block-0-toggle');
    expect(toggle('Bench press', false)).toBeTruthy();
    expect(toggle('Run', true)).toBeTruthy();

    await press('block-0-move-down');
    expect(names()).toEqual(['Run', 'Bench press']);
    expect(toggle('Bench press', false)).toBeTruthy();
    await press('block-1-remove');
    expect(names()).toEqual(['Run']);
  });

  it.each(['', '0', '0.0'])('keeps the warning of weight %j in sight, once', async (weight) => {
    const sets = [row({ weightInput: '60' }), row({ weightInput: weight })];
    await render(<Harness initial={[bench(sets)]} collapsible warnMissingWeight />);
    expect(screen.queryByTestId('block-0-weight-warning')).toBeNull();

    await press('block-0-toggle');

    expect(screen.getByTestId('block-0-weight-warning')).toHaveTextContent('Weight not entered');
    expect(screen.getAllByText('Weight not entered')).toHaveLength(1);

    await press('block-0-toggle');

    expect(screen.queryByTestId('block-0-weight-warning')).toBeNull();
    expect(screen.getByTestId('block-0-set-1-weight-warning')).toBeTruthy();
    expect(screen.getAllByText('Weight not entered')).toHaveLength(1);
  });

  it.each([
    ['all weights filled', bench([row({ weightInput: '0.1' }), row({ weightInput: '60' })]), true],
    ['a bodyweight exercise', bench([row()], { equipment: 'bodyweight' }), true],
    ['a workout without a template', bench([row()]), false],
  ])('shows no collapsed warning for %s', async (_case, item, warnMissingWeight) => {
    await render(
      <Harness initial={[item]} collapsible warnMissingWeight={warnMissingWeight} />,
    );

    await press('block-0-toggle');

    expect(screen.queryByText('Weight not entered')).toBeNull();
  });

  it('can still be collapsed while the other controls are locked', async () => {
    await render(<Harness initial={[bench()]} collapsible disabled />);

    await press('block-0-toggle');

    expect(toggle('Bench press', false)).toBeTruthy();
    expect(screen.getByTestId('block-0-remove')).toBeDisabled();
  });
});

describe('WorkoutExerciseBlock check-off', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  const onToggle = jest.fn<void, [string]>();
  const sets = [row(), row(), row()];
  const [first, second] = sets;
  const noop = () => {};

  const renderBlock = (
    values: { completed?: string[]; currentSetId?: string | null; disabled?: boolean } = {},
    renderBelowSet?: (setId: string) => React.ReactNode,
  ) =>
    render(
      <ThemeProvider>
        <WorkoutExerciseBlock
          block={bench(sets)}
          index={0}
          blockCount={1}
          unitSystem="metric"
          disabled={values.disabled}
          checkOff={{
            completedSetIds: values.completed ?? [first.localId],
            currentSetId: values.currentSetId === undefined ? second.localId : values.currentSetId,
            onToggle,
            renderBelowSet,
          }}
          onMove={noop}
          onRemove={noop}
          onToggleRpe={noop}
          onAddSet={noop}
          onRemoveSet={noop}
          onChangeSet={noop}
        />
      </ThemeProvider>,
    );
  const check = (set: number) => screen.getByTestId(`block-0-set-${set}-check`);
  const outline = (set: number) =>
    ReactNative.StyleSheet.flatten((check(set).children[0] as ReturnType<typeof check>).props.style);

  it('has no checkbox without the check-off', async () => {
    await render(<Harness initial={[bench()]} />);

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByTestId('block-0-set-0-check')).toBeNull();
  });

  it('names each checkbox by set and exercise and tells the three states apart', async () => {
    await renderBlock();

    expect(screen.getByRole('checkbox', { name: 'Bench press set 1', checked: true })).toBeTruthy();
    expect(
      screen.getByRole('checkbox', { name: 'Bench press set 2, current set', checked: false }),
    ).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Bench press set 3', checked: false })).toBeTruthy();
    // A star takes the place of the number; the current outline is thicker, not only colored.
    expect(within(check(0)).queryByText('1')).toBeNull();
    expect(within(check(1)).getByText('2')).toBeTruthy();
    expect(within(check(2)).getByText('3')).toBeTruthy();
    expect(outline(1).borderWidth).toBeGreaterThan(outline(2).borderWidth as number);
    expect(outline(1).borderColor).not.toBe(outline(2).borderColor);
  });

  it('shows a completed set as completed even if it is named current', async () => {
    await renderBlock({ currentSetId: first.localId });

    expect(screen.getByRole('checkbox', { name: 'Bench press set 1', checked: true })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /current set/ })).toBeNull();
  });

  it('has targets of at least 44 x 44', async () => {
    await renderBlock();

    for (const set of [0, 1, 2]) {
      expect(check(set)).toHaveStyle({ minWidth: 44, minHeight: 44 });
    }
  });

  it('toggles the pressed set, open or completed', async () => {
    await renderBlock();

    await press('block-0-set-0-check');
    await press('block-0-set-1-check');

    expect(onToggle.mock.calls).toEqual([[first.localId], [second.localId]]);
  });

  it('toggles with Space on web, once while the key is held', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await renderBlock();
    const preventDefault = jest.fn();

    await fireEvent(check(1), 'keyDown', { key: 'a', preventDefault });
    await fireEvent(check(1), 'keyDown', { key: ' ', preventDefault });
    await fireEvent(check(1), 'keyDown', { key: ' ', repeat: true, preventDefault });

    expect(onToggle.mock.calls).toEqual([[second.localId]]);
    expect(preventDefault).toHaveBeenCalledTimes(2);
  });

  it('locks the check-off while disabled, also for Space on web', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await renderBlock({ disabled: true });

    expect(check(0)).toBeDisabled();
    await press('block-0-set-1-check');
    await fireEvent(check(1), 'keyDown', { key: ' ', preventDefault: jest.fn() });
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('puts the slot under its set only', async () => {
    await renderBlock({}, (setId) =>
      setId === first.localId ? <ReactNative.Text testID="slot">Rest</ReactNative.Text> : null,
    );

    expect(screen.getAllByTestId('slot')).toHaveLength(1);
  });
});
