import {
  EXERCISE_ARTWORK_BY_SLUG,
  getExerciseArtworkSource,
  STANDARD_EXERCISE_SLUGS,
} from '../exercise-artwork';
import {
  distanceInputToKm,
  formatDistance,
  formatDuration,
  formatPace,
  formatVolume,
  formatWeight,
  getDistanceUnitLabel,
  getWeightUnitLabel,
  kgToWeightInput,
  kmToDistanceInput,
  minutesInputToSeconds,
  parseDecimalInput,
  parseDurationInput,
  secondsToMinutesInput,
  weightInputToKg,
} from '../units';

describe('workouts/units.ts', () => {
  describe('parseDecimalInput', () => {
    it('normalizes localized decimal commas to dots and trims whitespace', () => {
      expect(parseDecimalInput('82,5')).toBe(82.5);
      expect(parseDecimalInput('  100,25  ')).toBe(100.25);
      expect(parseDecimalInput('0,5')).toBe(0.5);
      expect(parseDecimalInput('.75')).toBe(0.75);
      expect(parseDecimalInput(',75')).toBe(0.75);
      expect(parseDecimalInput('102.5')).toBe(102.5);
    });

    it('returns null for empty or non-numeric strings', () => {
      expect(parseDecimalInput('')).toBeNull();
      expect(parseDecimalInput('   ')).toBeNull();
      expect(parseDecimalInput('abc')).toBeNull();
      expect(parseDecimalInput('1.2.3')).toBeNull();
      expect(parseDecimalInput('1,2,3')).toBeNull();
      expect(parseDecimalInput('NaN')).toBeNull();
      expect(parseDecimalInput('Infinity')).toBeNull();
    });
  });

  describe('parseDurationInput and formatDuration', () => {
    it('parses MM:SS including MM > 59 and H:MM:SS within 1..86400s', () => {
      expect(parseDurationInput('05:30')).toBe(330);
      expect(parseDurationInput('5:30')).toBe(330);
      expect(parseDurationInput('65:30')).toBe(3930);
      expect(parseDurationInput('1:05:30')).toBe(3930);
      expect(parseDurationInput('0:01')).toBe(1);
      expect(parseDurationInput('24:00:00')).toBe(86400);
    });

    it('rejects out-of-range or malformed durations', () => {
      expect(parseDurationInput('')).toBeNull();
      expect(parseDurationInput('0:00')).toBeNull();
      expect(parseDurationInput('24:00:01')).toBeNull();
      expect(parseDurationInput('05:60')).toBeNull();
      expect(parseDurationInput('1:60:00')).toBeNull();
      expect(parseDurationInput('45')).toBeNull();
      expect(parseDurationInput('5:3')).toBeNull();
      expect(parseDurationInput('abc')).toBeNull();
    });

    it('formats tabular durations for sub-hour and multi-hour values', () => {
      expect(formatDuration(0)).toBe('00:00');
      expect(formatDuration(305)).toBe('05:05');
      expect(formatDuration(2700)).toBe('45:00');
      expect(formatDuration(3930)).toBe('1:05:30');
    });
  });

  describe('session minutes conversions', () => {
    it('converts integer session minutes 0..1440 to/from seconds', () => {
      expect(minutesInputToSeconds('0')).toBe(0);
      expect(minutesInputToSeconds('45')).toBe(2700);
      expect(minutesInputToSeconds('1440')).toBe(86400);
      expect(minutesInputToSeconds('')).toBeNull();
      expect(minutesInputToSeconds('-1')).toBeNull();
      expect(minutesInputToSeconds('1441')).toBeNull();
      expect(minutesInputToSeconds('45.5')).toBeNull();
      expect(minutesInputToSeconds('abc')).toBeNull();

      expect(secondsToMinutesInput(null)).toBe('');
      expect(secondsToMinutesInput(0)).toBe('0');
      expect(secondsToMinutesInput(2700)).toBe('45');
    });
  });

  describe('weight and distance conversions & formatting', () => {
    it('normalizes 0 and null to null for bodyweight and duration-only cardio', () => {
      expect(weightInputToKg(0, 'metric')).toBeNull();
      expect(weightInputToKg(0, 'imperial')).toBeNull();
      expect(weightInputToKg(null, 'metric')).toBeNull();
      expect(distanceInputToKm(0, 'metric')).toBeNull();
      expect(distanceInputToKm(0, 'imperial')).toBeNull();
      expect(distanceInputToKm(null, 'imperial')).toBeNull();
    });

    it('converts metric and imperial weights/distances with deterministic rounding', () => {
      expect(weightInputToKg(82.555, 'metric')).toBe(82.56);
      expect(weightInputToKg(135, 'imperial')).toBe(61.23);
      expect(kgToWeightInput(61.23, 'imperial')).toBe('135');
      expect(kgToWeightInput(80, 'metric')).toBe('80');
      expect(kgToWeightInput(null, 'imperial')).toBe('');

      expect(distanceInputToKm(5.1234, 'metric')).toBe(5.123);
      expect(distanceInputToKm(3.11, 'imperial')).toBe(5.005);
      expect(kmToDistanceInput(5, 'imperial')).toBe('3.11');
      expect(kmToDistanceInput(5.25, 'metric')).toBe('5.25');
      expect(kmToDistanceInput(null, 'metric')).toBe('');
    });

    it('formats weight, volume, distance, and unit labels cleanly', () => {
      expect(getWeightUnitLabel('metric')).toBe('kg');
      expect(getWeightUnitLabel('imperial')).toBe('lb');
      expect(getDistanceUnitLabel('metric')).toBe('km');
      expect(getDistanceUnitLabel('imperial')).toBe('mi');

      expect(formatWeight(null, 'metric')).toBe('BW');
      expect(formatWeight(0, 'imperial')).toBe('BW');
      expect(formatWeight(80, 'metric')).toBe('80 kg');
      expect(formatWeight(80, 'imperial')).toBe('176.4 lb');

      expect(formatVolume(12450, 'metric')).toBe('12,450 kg');
      expect(formatVolume(12450, 'imperial')).toBe('27,448 lb');

      expect(formatDistance(5, 'metric')).toBe('5.00 km');
      expect(formatDistance(5, 'imperial')).toBe('3.11 mi');
    });

    it('formats pace in metric and imperial including sub-minute values and :59.95 rounding', () => {
      expect(formatPace(300, 'metric')).toBe('5:00 /km');
      expect(formatPace(300, 'imperial')).toBe('8:03 /mi');
      expect(formatPace(45, 'metric')).toBe('0:45 /km');
      expect(formatPace(30, 'imperial')).toBe('0:48 /mi');
      expect(formatPace(59.95, 'metric')).toBe('1:00 /km');
      expect(formatPace(119.95, 'metric')).toBe('2:00 /km');
      expect(formatPace(59.95 * 0.6213711922, 'imperial')).toBe('1:00 /mi');
    });
  });

  describe('exercise artwork catalog mapping', () => {
    it('maps all 45 standard catalog slugs and returns null for custom exercises', () => {
      expect(STANDARD_EXERCISE_SLUGS).toHaveLength(45);
      expect(Object.keys(EXERCISE_ARTWORK_BY_SLUG)).toHaveLength(45);
      for (const slug of STANDARD_EXERCISE_SLUGS) {
        expect(getExerciseArtworkSource(slug)).toBeTruthy();
      }
      expect(getExerciseArtworkSource(null)).toBeNull();
      expect(getExerciseArtworkSource(undefined)).toBeNull();
      expect(getExerciseArtworkSource('unknown-custom-slug')).toBeNull();
    });
  });
});
