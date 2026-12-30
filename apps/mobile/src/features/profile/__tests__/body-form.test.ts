import type { BodyDataResponse } from '@elumia/api-client';

import {
  birthYearInputToInt,
  bodyDataToFormValues,
  type BodyFormValues,
  bodyHeightImperialInputsToCm,
  bodyHeightMetricInputToCm,
  bodyWeightInputToKg,
  buildBodyDataRequest,
  CM_PER_INCH,
  cmToBodyHeightImperialInputs,
  cmToBodyHeightMetricInput,
  getCurrentYearInTimezone,
  kgToBodyWeightInput,
  MAX_HEIGHT_INCHES,
  MAX_WEIGHT_LB,
  MIN_HEIGHT_INCHES,
  MIN_WEIGHT_LB,
  validateBodyForm,
} from '@/features/profile/body-form';
import { KG_TO_LB } from '@/features/workouts/units';

const CURRENT_YEAR = 2026;

const EMPTY_VALUES: BodyFormValues = {
  weight: '',
  heightMetric: '',
  heightFeet: '',
  heightInches: '',
  birthYear: '',
  sex: null,
  activityLevel: null,
  goal: null,
};

const VALID_METRIC: BodyFormValues = {
  weight: '72.5',
  heightMetric: '175.5',
  heightFeet: '',
  heightInches: '',
  birthYear: '1990',
  sex: 'female',
  activityLevel: 'moderately_active',
  goal: 'maintain',
};

const VALID_IMPERIAL: BodyFormValues = {
  weight: '154.3',
  heightMetric: '',
  heightFeet: '5',
  heightInches: '9',
  birthYear: '1990',
  sex: 'prefer_not_to_say',
  activityLevel: 'very_active',
  goal: 'gain',
};

describe('body-form unit conversions', () => {
  it('round-trips every imperial weight (44.1..771.6 lb) with zero drift', () => {
    for (let tenths = Math.round(MIN_WEIGHT_LB * 10); tenths <= Math.round(MAX_WEIGHT_LB * 10); tenths++) {
      const lb = tenths / 10;
      const converted = bodyWeightInputToKg(String(lb), 'imperial');
      expect(converted.error).toBeUndefined();
      expect(converted.value).not.toBeNull();
      const roundTripped = kgToBodyWeightInput(converted.value, 'imperial');
      expect(Number(roundTripped)).toBe(lb);
    }
  });

  it('round-trips every imperial height (39.4..98.4 in) using exact 2.54 cm/in with zero drift', () => {
    expect(CM_PER_INCH).toBe(2.54);
    for (
      let tenths = Math.round(MIN_HEIGHT_INCHES * 10);
      tenths <= Math.round(MAX_HEIGHT_INCHES * 10);
      tenths++
    ) {
      const totalInches = tenths / 10;
      const feet = Math.floor(totalInches / 12);
      const inches = Number((totalInches - feet * 12).toFixed(1));
      const converted = bodyHeightImperialInputsToCm(String(feet), String(inches));
      expect(converted.error).toBeUndefined();
      expect(converted.value).not.toBeNull();
      const roundTripped = cmToBodyHeightImperialInputs(converted.value);
      const backInches = Number(
        (Number(roundTripped.feet) * 12 + Number(roundTripped.inches)).toFixed(1),
      );
      expect(backInches).toBe(totalInches);
    }
  });

  it('accepts both dot and comma decimal inputs in metric and imperial', () => {
    expect(bodyWeightInputToKg('70,25', 'metric')).toEqual({ value: 70.25 });
    expect(bodyWeightInputToKg('70.25', 'metric')).toEqual({ value: 70.25 });
    expect(bodyWeightInputToKg('154,3', 'imperial')).toEqual({
      value: Number((154.3 / KG_TO_LB).toFixed(2)),
    });
    expect(bodyHeightMetricInputToCm('175,4')).toEqual({ value: 175.4 });
    expect(bodyHeightImperialInputsToCm('5', '9,5')).toEqual({ value: 176.5 });
  });

  it('preserves unedited stored kg and cm values when saving other fields in imperial mode', () => {
    const saved: BodyDataResponse = {
      weight_kg: 70.0,
      height_cm: 100.0,
      birth_year: 1990,
      sex: 'male',
      activity_level: 'sedentary',
      goal: 'lose',
      updated_at: '2026-12-30T00:00:00Z',
    };
    const hydrated = bodyDataToFormValues(saved, 'imperial');
    expect(hydrated.weight).toBe('154.3');
    expect(hydrated.heightFeet).toBe('3');
    expect(hydrated.heightInches).toBe('3.4');

    const payload = buildBodyDataRequest({ ...hydrated, goal: 'maintain' }, 'imperial', saved, {
      currentYear: CURRENT_YEAR,
    });
    expect(payload.weight_kg).toBe(70.0);
    expect(payload.height_cm).toBe(100.0);
    expect(payload.goal).toBe('maintain');
  });
});

describe('validateBodyForm boundary and precision rules', () => {
  it('allows every field to be empty', () => {
    expect(validateBodyForm(EMPTY_VALUES, 'metric', { currentYear: CURRENT_YEAR })).toEqual({});
    expect(validateBodyForm(EMPTY_VALUES, 'imperial', { currentYear: CURRENT_YEAR })).toEqual({});
  });

  it.each(['20.00', '350.00'])('accepts exact metric weight boundary %s kg', (weight) => {
    expect(
      validateBodyForm({ ...VALID_METRIC, weight }, 'metric', { currentYear: CURRENT_YEAR }),
    ).toEqual({});
  });

  it.each(['19.99', '350.01', '70.123', 'abc'])(
    'rejects invalid or out-of-range metric weight %s kg',
    (weight) => {
      const errors = validateBodyForm({ ...VALID_METRIC, weight }, 'metric', {
        currentYear: CURRENT_YEAR,
      });
      expect(Object.keys(errors)).toEqual(['weight_kg']);
    },
  );

  it.each(['44.1', '771.6'])('accepts exact imperial weight boundary %s lb', (weight) => {
    expect(
      validateBodyForm({ ...VALID_IMPERIAL, weight }, 'imperial', { currentYear: CURRENT_YEAR }),
    ).toEqual({});
  });

  it.each(['44.0', '771.7', '154.32', 'abc'])(
    'rejects invalid or out-of-range imperial weight %s lb',
    (weight) => {
      const errors = validateBodyForm({ ...VALID_IMPERIAL, weight }, 'imperial', {
        currentYear: CURRENT_YEAR,
      });
      expect(Object.keys(errors)).toEqual(['weight_kg']);
    },
  );

  it.each(['100.0', '250.0'])('accepts exact metric height boundary %s cm', (heightMetric) => {
    expect(
      validateBodyForm({ ...VALID_METRIC, heightMetric }, 'metric', {
        currentYear: CURRENT_YEAR,
      }),
    ).toEqual({});
  });

  it.each(['99.9', '250.1', '175.12', 'xyz'])(
    'rejects invalid or out-of-range metric height %s cm',
    (heightMetric) => {
      const errors = validateBodyForm({ ...VALID_METRIC, heightMetric }, 'metric', {
        currentYear: CURRENT_YEAR,
      });
      expect(Object.keys(errors)).toEqual(['height_cm']);
    },
  );

  it.each([
    ['3', '3.4'],
    ['3', '4'],
    ['8', '2'],
    ['8', '2.4'],
    ['6', ''],
  ])('accepts valid imperial height %s ft %s in', (heightFeet, heightInches) => {
    expect(
      validateBodyForm({ ...VALID_IMPERIAL, heightFeet, heightInches }, 'imperial', {
        currentYear: CURRENT_YEAR,
      }),
    ).toEqual({});
  });

  it.each([
    ['3', '3.3'],
    ['3', '3'],
    ['8', '2.5'],
    ['8', '3'],
    ['5', '12'],
    ['5', '9.12'],
    ['', '10'],
    ['abc', '5'],
  ])('rejects invalid or out-of-range imperial height %s ft %s in', (heightFeet, heightInches) => {
    const errors = validateBodyForm({ ...VALID_IMPERIAL, heightFeet, heightInches }, 'imperial', {
      currentYear: CURRENT_YEAR,
    });
    expect(Object.keys(errors)).toEqual(['height_cm']);
  });

  it.each(['1900', String(CURRENT_YEAR)])('accepts exact birth year boundary %s', (birthYear) => {
    expect(
      validateBodyForm({ ...VALID_METRIC, birthYear }, 'metric', { currentYear: CURRENT_YEAR }),
    ).toEqual({});
  });

  it.each(['1899', String(CURRENT_YEAR + 1), '1990.5', '-1990', '199a'])(
    'rejects invalid or out-of-range birth year %s',
    (birthYear) => {
      const errors = validateBodyForm({ ...VALID_METRIC, birthYear }, 'metric', {
        currentYear: CURRENT_YEAR,
      });
      expect(Object.keys(errors)).toEqual(['birth_year']);
    },
  );

  it('resolves current year in profile timezone with UTC fallback', () => {
    const yearInTokyo = getCurrentYearInTimezone(
      'Asia/Tokyo',
      new Date('2026-12-31T20:00:00Z'),
    );
    expect(yearInTokyo).toBe(2027);
    expect(
      getCurrentYearInTimezone('Invalid/Zone', new Date('2026-06-15T12:00:00Z')),
    ).toBe(2026);
    expect(birthYearInputToInt('2026', 2026)).toEqual({ value: 2026 });
  });
});

describe('buildBodyDataRequest', () => {
  it('sends null for every empty or cleared field for full replacement', () => {
    expect(buildBodyDataRequest(EMPTY_VALUES, 'metric', null, { currentYear: CURRENT_YEAR })).toEqual({
      weight_kg: null,
      height_cm: null,
      birth_year: null,
      sex: null,
      activity_level: null,
      goal: null,
    });
  });

  it('converts metric inputs including formatting', () => {
    expect(cmToBodyHeightMetricInput(175)).toBe('175');
    expect(kgToBodyWeightInput(70.5, 'metric')).toBe('70.5');
    expect(
      buildBodyDataRequest(
        {
          ...VALID_METRIC,
          weight: '72,55',
          heightMetric: '175,4',
          birthYear: ' 1990 ',
        },
        'metric',
        null,
        { currentYear: CURRENT_YEAR },
      ),
    ).toEqual({
      weight_kg: 72.55,
      height_cm: 175.4,
      birth_year: 1990,
      sex: 'female',
      activity_level: 'moderately_active',
      goal: 'maintain',
    });
  });
});
