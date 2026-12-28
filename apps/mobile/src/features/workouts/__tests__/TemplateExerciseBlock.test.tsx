import type { WorkoutTemplateWriteRequest } from '@elumia/api-client';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';

import {
  type EditableExerciseBlock,
  type EditableSetRow,
  emptySetRow,
  nextLocalId,
  validateTemplate,
} from '../template-form';
import { TemplateExerciseBlock } from '../TemplateExerciseBlock';
import type { UnitSystem } from '../units';

const row = (values: Partial<EditableSetRow> = {}): EditableSetRow => ({
  ...emptySetRow(),
  ...values,
});

function block(
  name: string,
  sets: EditableSetRow[],
  modality: 'strength' | 'cardio' = 'strength',
): EditableExerciseBlock {
  return {
    localId: nextLocalId(),
    exerciseId: name,
    exerciseSlug: null,
    exerciseName: name,
    modality,
    muscleGroup: modality === 'cardio' ? 'cardio' : 'chest',
    equipment: modality === 'cardio' ? 'cardio_machine' : 'barbell',
    sets,
  };
}

const bench = (sets = [row({ repsMinInput: '8' })]) => block('Bench press', sets);
const run = (sets = [row({ durationInput: '25:00' })]) => block('Run', sets, 'cardio');

const payload = jest.fn<void, [WorkoutTemplateWriteRequest | null]>();

/** Holds the form state as the editor does, and validates on `Check`. */
function Harness({
  initial,
  unitSystem = 'metric',
  disabled,
}: {
  initial: EditableExerciseBlock[];
  unitSystem?: UnitSystem;
  disabled?: boolean;
}) {
  const [blocks, setBlocks] = useState(initial);
  const [result, setResult] = useState<ReturnType<typeof validateTemplate> | null>(null);
  const updateSets = (id: string, update: (sets: EditableSetRow[]) => EditableSetRow[]) =>
    setBlocks((prev) =>
      prev.map((item) => (item.localId === id ? { ...item, sets: update(item.sets) } : item)),
    );

  return (
    <ThemeProvider>
      {blocks.map((item, index) => (
        <TemplateExerciseBlock
          key={item.localId}
          block={item}
          index={index}
          blockCount={blocks.length}
          unitSystem={unitSystem}
          disabled={disabled}
          setErrors={result?.setErrors}
          error={result?.blockErrors[item.localId]}
          onMove={(direction) =>
            setBlocks((prev) => {
              const next = [...prev];
              const [moved] = next.splice(index, 1);
              next.splice(index + direction, 0, moved);
              return next;
            })
          }
          onRemove={() => setBlocks((prev) => prev.filter((other) => other !== item))}
          onAddSet={() => updateSets(item.localId, (sets) => [...sets, { ...sets[sets.length - 1], localId: nextLocalId() }])}
          onRemoveSet={(id) =>
            updateSets(item.localId, (sets) => sets.filter((set) => set.localId !== id))
          }
          onChangeSet={(id, field, value) =>
            updateSets(item.localId, (sets) =>
              sets.map((set) => (set.localId === id ? { ...set, [field]: value } : set)),
            )
          }
        />
      ))}
      <ReactNative.Text
        testID="check"
        onPress={() => {
          const next = validateTemplate('Push day', blocks, unitSystem);
          payload(next.payload);
          setResult(next);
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

describe('TemplateExerciseBlock', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('names the exercise, its inputs, and its actions', async () => {
    await render(<Harness initial={[bench()]} />);

    expect(screen.getByRole('header', { name: 'Bench press' })).toBeTruthy();
    expect(screen.getByText('Strength · 1 set')).toBeTruthy();
    expect(screen.getByLabelText('Bench press set 1 reps')).toHaveProp('value', '8');
    expect(screen.getByLabelText('Bench press set 1 maximum reps, optional')).toBeTruthy();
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
    expect(screen.getByTestId('block-0-set-0-duration')).toHaveProp('value', '25:00');
    expect(screen.getByLabelText('Run set 1 duration, minutes and seconds')).toBeTruthy();
    expect(screen.getByLabelText(`Run set 1 distance in ${unit}`)).toBeTruthy();
    expect(screen.queryByTestId('block-0-set-0-reps')).toBeNull();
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
    expect(screen.getByTestId('block-0-set-0-remove')).toBeDisabled();
  });

  it('reorders between the ends and removes an exercise', async () => {
    await render(<Harness initial={[bench(), run()]} />);
    expect(screen.getByTestId('block-0-move-up')).toBeDisabled();
    expect(screen.getByTestId('block-0-move-down')).toBeEnabled();
    expect(screen.getByTestId('block-1-move-up')).toBeEnabled();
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

    for (const id of ['move-down', 'remove', 'add-set', 'set-0-remove']) {
      expect(screen.getByTestId(`block-0-${id}`)).toBeDisabled();
    }
    expect(screen.getByTestId('block-1-move-up')).toBeDisabled();
    expect(screen.getByTestId('block-0-set-0-reps')).toHaveProp('editable', false);
  });

  it('puts the inputs one under the other, each named, at large text sizes', async () => {
    jest
      .spyOn(ReactNative, 'useWindowDimensions')
      .mockReturnValue({ width: 320, height: 640, scale: 2, fontScale: 2 });
    await render(<Harness initial={[bench([row(), row()])]} />);

    expect(screen.queryByText('Set', { includeHiddenElements: true })).toBeNull();
    expect(screen.getAllByText('Reps', { includeHiddenElements: true })).toHaveLength(2);
  });

  it.each([
    [{ repsMinInput: '1' }],
    [{ repsMinInput: '1000' }],
    [{ repsMinInput: '8', repsMaxInput: '8' }],
    [{ repsMinInput: '8', repsMaxInput: '1000' }],
  ])('accepts the strength target %j', async (values) => {
    await render(<Harness initial={[bench([row(values)])]} />);
    await press('check');

    expect(screen.queryByRole('alert')).toBeNull();
    expect(payload).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Push day' }));
  });

  const REPS = 'Reps must be a whole number from 1 to 1000.';
  const MAX_REPS = 'Max reps must be a whole number from 1 to 1000, or empty.';

  it.each([
    [{ repsMinInput: '0' }, REPS],
    [{ repsMinInput: '1001' }, REPS],
    [{ repsMinInput: '1', repsMaxInput: '0' }, MAX_REPS],
    [{ repsMinInput: '8', repsMaxInput: '1001' }, MAX_REPS],
    [{ repsMinInput: '8', repsMaxInput: '7' }, 'Max reps cannot be lower than reps.'],
  ])('shows the error of the strength target %j', async (values, message) => {
    await render(<Harness initial={[bench([row(values)])]} />);
    await press('check');

    expect(screen.getByTestId('block-0-set-0-error')).toHaveTextContent(message);
    const input = screen.getByTestId('block-0-set-0-reps');
    expect(input).toHaveProp('accessibilityHint', message);
    expect(screen.getByTestId('block-0-set-0-error')).toHaveProp('id', input.props['aria-describedby']);
    expect(payload).toHaveBeenLastCalledWith(null);
  });

  it.each([
    [{ durationInput: '0:01' }],
    [{ durationInput: '24:00:00' }],
    [{ durationInput: '25:00', distanceInput: '0' }],
    [{ distanceInput: '1000' }],
  ])('accepts the cardio target %j', async (values) => {
    await render(<Harness initial={[run([row(values)])]} />);
    await press('check');

    expect(screen.queryByRole('alert')).toBeNull();
    expect(payload).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Push day' }));
  });

  const DURATION = 'Duration must use MM:SS or H:MM:SS (1s..24h).';

  it.each([
    [{ durationInput: '0:00' }, DURATION],
    [{ durationInput: '24:00:01' }, DURATION],
    [{ durationInput: '25:00', distanceInput: '-0.1' }, 'Enter a valid KM value.'],
    [{ distanceInput: '1000.1' }, 'Distance cannot exceed 1000 km.'],
    [{}, 'Enter a duration, a distance, or both.'],
    [{ distanceInput: '0' }, 'Enter a duration, a distance, or both.'],
  ])('shows the error of the cardio target %j', async (values, message) => {
    await render(<Harness initial={[run([row(values)])]} />);
    await press('check');

    expect(screen.getByTestId('block-0-set-0-error')).toHaveTextContent(message);
    expect(payload).toHaveBeenLastCalledWith(null);
  });

  const collapsed = (item: EditableExerciseBlock, unitSystem: UnitSystem = 'metric') => (
    <ThemeProvider>
      <TemplateExerciseBlock
        block={item}
        index={0}
        blockCount={1}
        unitSystem={unitSystem}
        expanded={false}
        onToggle={jest.fn()}
        onMove={jest.fn()}
        onRemove={jest.fn()}
        onAddSet={jest.fn()}
        onRemoveSet={jest.fn()}
        onChangeSet={jest.fn()}
        error="An exercise cannot exceed 100 sets."
      />
    </ThemeProvider>
  );

  it.each([
    ['equal fixed targets', [{ repsMinInput: '8' }, { repsMinInput: '8' }], '2 × 8'],
    ['equal ends', [{ repsMinInput: '8', repsMaxInput: '8' }], '1 × 8'],
    ['one repetition range', [{ repsMinInput: '8', repsMaxInput: '12' }], '1 × 8-12'],
    ['different sets', [{ repsMinInput: '10', repsMaxInput: '12' }, { repsMinInput: '6' }], '2 × 6-12'],
    ['an empty set', [{ repsMinInput: '8' }, {}], '2 × 8'],
    ['a zero', [{ repsMinInput: '0', repsMaxInput: '8' }], '1 × 8'],
  ])('sums up %s when collapsed', async (_label, sets, summary) => {
    await render(collapsed(bench(sets.map(row))));

    expect(screen.getByTestId('block-0-summary')).toHaveTextContent(summary);
  });

  it.each([
    ['metric', '20:00-25:00 · 5 km'],
    ['imperial', '20:00-25:00 · 5 mi'],
  ] as const)('sums up cardio targets with %s distance', async (unitSystem, summary) => {
    const sets = [row({ durationInput: '25:00', distanceInput: '5' }), row({ durationInput: '20:00' })];
    await render(collapsed(run(sets), unitSystem));

    expect(screen.getByTestId('block-0-summary')).toHaveTextContent(summary);
  });

  it('leaves only the header and the exercise error when collapsed without targets', async () => {
    await render(collapsed(bench([row()])));

    expect(screen.getByTestId('block-0-toggle')).toBeCollapsed();
    expect(screen.getByRole('button', { name: /Bench press.*1 set/, expanded: false })).toBeTruthy();
    expect(screen.queryByTestId('block-0-summary')).toBeNull();
    expect(screen.queryByTestId('block-0-set-0-reps')).toBeNull();
    expect(screen.queryByTestId('block-0-add-set')).toBeNull();
    expect(screen.queryByText('Reps', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('block-0-error')).toHaveTextContent(
      'An exercise cannot exceed 100 sets.',
    );
  });

  it('accepts 100 sets and shows the exercise error at 101', async () => {
    const sets = Array.from({ length: 100 }, () => row({ repsMinInput: '8' }));
    await render(<Harness initial={[bench(sets)]} />);
    await press('check');
    expect(screen.queryByTestId('block-0-error')).toBeNull();

    await press('block-0-add-set');
    await press('check');
    expect(screen.getByTestId('block-0-error')).toHaveTextContent(
      'An exercise cannot exceed 100 sets.',
    );
    expect(payload).toHaveBeenLastCalledWith(null);
  });
});
