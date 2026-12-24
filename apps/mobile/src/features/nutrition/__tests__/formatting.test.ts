import {
  computeScaledTotals,
  formatKcal,
  formatKcalValue,
  formatMacroGrams,
  formatMacroSummary,
  formatMacroValue,
  formatQuantityGrams,
  getLocalIsoDate,
  getMealSlotMeta,
  isMealSlot,
  isValidIsoDate,
  MEAL_SLOT_LABELS,
  MEAL_SLOTS,
  parseBoundedDecimal,
  parseDecimalInput,
  parseQuantityGrams,
  roundNutritionValue,
  stepIsoDate,
} from '../formatting';
import { openNutritionDiary } from '../open-nutrition-diary';

describe('nutrition/formatting.ts', () => {
  describe('localized decimal comma parsing and rounding', () => {
    it('normalizes localized decimal commas to dots and trims whitespace', () => {
      expect(parseDecimalInput('125,5')).toBe(125.5);
      expect(parseDecimalInput('  0,75  ')).toBe(0.75);
      expect(parseDecimalInput(',5')).toBe(0.5);
      expect(parseDecimalInput('170')).toBe(170);
      expect(parseDecimalInput('82.25')).toBe(82.25);
    });

    it('rejects empty, malformed, and out-of-range nutrition inputs', () => {
      expect(parseDecimalInput('')).toBeNull();
      expect(parseDecimalInput('   ')).toBeNull();
      expect(parseDecimalInput('1,2,3')).toBeNull();
      expect(parseDecimalInput('1.2.3')).toBeNull();
      expect(parseDecimalInput('abc')).toBeNull();
      expect(parseDecimalInput('NaN')).toBeNull();
      expect(parseDecimalInput('Infinity')).toBeNull();

      expect(parseQuantityGrams('125,555')).toBe(125.56);
      expect(parseQuantityGrams('0,1')).toBe(0.1);
      expect(parseQuantityGrams('5000')).toBe(5000);
      expect(parseQuantityGrams('0')).toBeNull();
      expect(parseQuantityGrams('0,09')).toBeNull();
      expect(parseQuantityGrams('-10')).toBeNull();
      expect(parseQuantityGrams('5000,01')).toBeNull();

      expect(parseBoundedDecimal('0,0', 0, 100, 2)).toBe(0);
      expect(parseBoundedDecimal('-0,0', 0, 100, 2)).toBe(0);
      expect(parseBoundedDecimal('100,01', 0, 100, 2)).toBeNull();
      expect(roundNutritionValue(-0.001, 1)).toBe(0);
    });
  });

  describe('kcal, macro, and gram formatters', () => {
    it('formats kcal, macros, quantities, and summaries cleanly', () => {
      expect(formatKcalValue(1849.6)).toBe('1850');
      expect(formatKcalValue(-5)).toBe('0');
      expect(formatKcalValue(Number.NaN)).toBe('0');
      expect(formatKcal(100.2)).toBe('100 kcal');

      expect(formatMacroValue(165.04)).toBe('165');
      expect(formatMacroValue(17.54)).toBe('17.5');
      expect(formatMacroGrams(6.14)).toBe('6.1g');
      expect(formatMacroGrams(0)).toBe('0g');
      expect(formatQuantityGrams(170)).toBe('170g');
      expect(formatQuantityGrams(82.55)).toBe('82.55g');

      expect(
        formatMacroSummary({
          calories_kcal: 100.4,
          protein_g: 17.5,
          carbs_g: 6.1,
          fat_g: 0.7,
        }),
      ).toBe('100 kcal · P 17.5g · C 6.1g · F 0.7g');
    });

    it('computes scaled totals from per-100g nutrition values', () => {
      expect(
        computeScaledTotals(
          {
            calories_kcal_100g: 59,
            protein_g_100g: 10.3,
            carbs_g_100g: 3.6,
            fat_g_100g: 0.4,
          },
          170,
        ),
      ).toEqual({
        calories_kcal: 100.3,
        protein_g: 17.5,
        carbs_g: 6.1,
        fat_g: 0.7,
      });
    });
  });

  describe('YYYY-MM-DD date helpers', () => {
    it('validates and steps calendar dates cleanly across month, year, and leap boundaries', () => {
      expect(isValidIsoDate('2026-12-20')).toBe(true);
      expect(isValidIsoDate('2024-02-29')).toBe(true);
      expect(isValidIsoDate('2026-02-29')).toBe(false);
      expect(isValidIsoDate('2026-13-01')).toBe(false);
      expect(isValidIsoDate('2026-12-20T00:00:00Z')).toBe(false);

      expect(stepIsoDate('2024-02-28', 1)).toBe('2024-02-29');
      expect(stepIsoDate('2026-03-01', -1)).toBe('2026-02-28');
      expect(stepIsoDate('2026-12-31', 1)).toBe('2027-01-01');
      expect(stepIsoDate('2026-01-01', -1)).toBe('2025-12-31');
      expect(stepIsoDate('invalid', 1)).toBe('invalid');

      expect(getLocalIsoDate(new Date(2026, 11, 20))).toBe('2026-12-20');
    });
  });

  describe('canonical 4-slot metadata', () => {
    it('exposes canonical slot labels, codes, and type guards', () => {
      expect(MEAL_SLOTS.map((slot) => slot.id)).toEqual([
        'breakfast',
        'lunch',
        'dinner',
        'snacks',
      ]);
      expect(MEAL_SLOTS.map((slot) => slot.code)).toEqual([
        'SLT.01 // BREAKFAST',
        'SLT.02 // LUNCH',
        'SLT.03 // DINNER',
        'SLT.04 // SNACKS',
      ]);
      expect(MEAL_SLOT_LABELS.snacks).toBe('Snacks');
      expect(getMealSlotMeta('dinner')).toEqual({
        id: 'dinner',
        label: 'Dinner',
        code: 'SLT.03 // DINNER',
      });
      expect(isMealSlot('breakfast')).toBe(true);
      expect(isMealSlot('brunch')).toBe(false);
    });
  });
});

describe('nutrition/open-nutrition-diary.ts', () => {
  it('navigates directly when Nutrition stack is unvisited or at index', () => {
    const navigate = jest.fn();
    const dismissAll = jest.fn();

    openNutritionDiary({ navigate, dismissAll }, { routes: [{ name: 'home' }] });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/(app)/nutrition?view=diary');
    expect(dismissAll).not.toHaveBeenCalled();

    navigate.mockClear();
    openNutritionDiary(
      { navigate, dismissAll },
      { routes: [{ name: 'nutrition', state: { routes: [{ name: 'index' }] } }] },
    );
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(dismissAll).not.toHaveBeenCalled();
  });

  it('dismisses disposable lookup/scanner screens before returning to Diary', () => {
    const navigate = jest.fn();
    const dismissAll = jest.fn();

    openNutritionDiary(
      { navigate, dismissAll },
      {
        routes: [
          {
            name: 'nutrition',
            state: { routes: [{ name: 'index' }, { name: 'lookup' }, { name: 'scanner' }] },
          },
        ],
      },
    );

    expect(dismissAll).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenLastCalledWith('/(app)/nutrition?view=diary');
  });

  it('opens a given date, on both navigations when leftover screens are dismissed', () => {
    const navigate = jest.fn();
    const dismissAll = jest.fn();
    const diary = '/(app)/nutrition?view=diary&date=2026-12-21';

    openNutritionDiary({ navigate, dismissAll }, undefined, '2026-12-21');
    expect(navigate.mock.calls).toEqual([[diary]]);
    expect(dismissAll).not.toHaveBeenCalled();

    navigate.mockClear();
    openNutritionDiary(
      { navigate, dismissAll },
      {
        routes: [
          { name: 'nutrition', state: { routes: [{ name: 'index' }, { name: 'lookup' }] } },
        ],
      },
      '2026-12-21',
    );
    expect(dismissAll).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls).toEqual([[diary], [diary]]);
  });

  it.each([
    'targets',
    'custom-foods/new',
    'custom-foods/[id]',
    'saved-meals/new',
    'saved-meals/[id]',
  ])('keeps active %s draft protected beneath Diary', (draftRoute) => {
    const navigate = jest.fn();
    const dismissAll = jest.fn();

    openNutritionDiary(
      { navigate, dismissAll },
      {
        routes: [
          {
            name: 'nutrition',
            state: { routes: [{ name: 'index' }, { name: draftRoute }] },
          },
        ],
      },
    );

    expect(dismissAll).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/(app)/nutrition?view=diary');
  });
});
