import {
  type EditableExerciseBlock,
  emptySetRow,
  nextLocalId,
  validateTemplate,
} from '@/features/workouts/template-form';

function makeBlock(setCount: number): EditableExerciseBlock {
  return {
    localId: nextLocalId(),
    exerciseId: 'bench',
    exerciseSlug: null,
    exerciseName: 'Bench Press',
    modality: 'strength',
    muscleGroup: 'chest',
    equipment: 'barbell',
    sets: Array.from({ length: setCount }, () => ({ ...emptySetRow(), repsMinInput: '8' })),
  };
}

const validate = (name: string, blocks: EditableExerciseBlock[]) =>
  validateTemplate(name, blocks, 'metric');

describe('validateTemplate limits', () => {
  it.each(['N', '💪'])('accepts 80 characters and rejects 81 (%s)', (char) => {
    const atLimit = validate(char.repeat(80), [makeBlock(1)]);
    expect(atLimit.nameError).toBeNull();
    expect(atLimit.payload?.name).toBe(char.repeat(80));

    expect(validate(char.repeat(81), [makeBlock(1)])).toEqual({
      nameError: 'Name must be 80 characters or fewer.',
      blocksError: null,
      blockErrors: {},
      setErrors: {},
      payload: null,
    });
  });

  it('accepts 100 sets in an exercise and rejects 101', () => {
    expect(validate('Push', [makeBlock(100)]).payload?.exercises[0].sets).toHaveLength(100);

    const over = makeBlock(101);
    expect(validate('Push', [over])).toEqual({
      nameError: null,
      blocksError: null,
      blockErrors: { [over.localId]: 'An exercise cannot exceed 100 sets.' },
      setErrors: {},
      payload: null,
    });
  });

  it('accepts 200 sets in a template and rejects 201', () => {
    const atLimit = validate('Push', [makeBlock(100), makeBlock(100)]);
    expect(atLimit.payload?.exercises.flatMap((exercise) => exercise.sets)).toHaveLength(200);

    expect(validate('Push', [makeBlock(100), makeBlock(100), makeBlock(1)])).toEqual({
      nameError: null,
      blocksError: 'A template cannot exceed 200 total sets.',
      blockErrors: {},
      setErrors: {},
      payload: null,
    });
  });
});
