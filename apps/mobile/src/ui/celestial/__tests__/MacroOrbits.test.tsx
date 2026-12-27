import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import * as ReactNative from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { DayPlanet } from '@/ui/celestial/DayPlanet';
import { MACRO_ORBITS, orbitArc, orbitPoint } from '@/ui/celestial/geometry';
import type { MacroAmount, MacroData, MacroKey } from '@/ui/celestial/MacroOrbits';

const onSelect = jest.fn();

function Selectable({ protein }: { protein: MacroAmount }) {
  const [selected, setSelected] = useState<MacroKey | null>(null);
  const macros: MacroData = {
    values: {
      protein,
      carbs: { value: 110, target: 220 },
      fat: { value: 35, target: 70 },
    },
    selected,
    onSelect: (next) => {
      onSelect(next);
      setSelected(next);
    },
  };
  return <DayPlanet testID="planet" calories={1200} target={2000} macros={macros} />;
}

const planet = (protein: MacroAmount) => (
  <ThemeProvider>
    <Selectable protein={protein} />
  </ThemeProvider>
);

const node = (id: string) => screen.queryByTestId(id, { includeHiddenElements: true });
const target = (key: MacroKey) => screen.getByTestId(`macro-target-${key}`);
const opacity = (key: MacroKey) =>
  [node(`macro-back-${key}`), node(`macro-front-${key}`)].map((half) => half?.props.opacity);
const press = async (key: MacroKey) => {
  await fireEvent.press(target(key));
  // `scheduleOnRN` is a microtask, which the fake timers hold back.
  await act(() => jest.runOnlyPendingTimers());
};
/** The host view of an SVG group has its transform as a matrix. */
const moonAt = (turn: number) => {
  const { x, y } = orbitPoint(turn, MACRO_ORBITS[0])!;
  return [1, 0, 0, 1, x, y];
};

/** Protein, carbs, and fat at half their targets: the moons are close together, at the front. */
const HALF = { value: 75, target: 150 };

const layOut = (width: number) =>
  fireEvent(screen.getByTestId('planet'), 'layout', {
    nativeEvent: { layout: { width, height: (width * 264) / 400 } },
  });

/** The centre of the protein moon, seen from the touch area of another macro. */
const onProteinMoon = (from: MacroKey, width: number) => {
  const center = (index: number) => {
    const { x, y } = orbitPoint(0.25, MACRO_ORBITS[index])!;
    const angle = (-17 * Math.PI) / 180;
    return [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
  };
  const scale = width / 400;
  const half = Math.max(44, 44 * scale) / 2;
  const [px, py] = center(0);
  const [x, y] = center(from === 'carbs' ? 1 : 2);
  return { x: half + (px - x) * scale, y: half + (py - y) * scale };
};

describe('MacroOrbits', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    onSelect.mockClear();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    // The Reanimated mock never runs reactions: run it after each render, as a settled motion.
    jest.spyOn(Reanimated, 'useAnimatedReaction').mockImplementation((prepare, react) => {
      useEffect(() => react(prepare(), null));
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('selects a macro, dims the other two orbits, and clears it on a second press', async () => {
    await render(planet({ value: 75, target: 150 }));

    await press('protein');
    expect(onSelect).toHaveBeenLastCalledWith('protein');
    expect(target('protein')).toBeSelected();
    expect(target('carbs')).not.toBeSelected();
    expect(opacity('protein')).toEqual([1, 1]);
    expect(opacity('carbs')).toEqual([0.28, 0.28]);
    expect(opacity('fat')).toEqual([0.28, 0.28]);

    await press('protein');
    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(target('protein')).not.toBeSelected();
    expect(opacity('carbs')).toEqual([1, 1]);
  });

  it.each<[number, number, string]>([
    [0, 0, 'Protein, 0 of 150 grams'],
    [-1, 0, 'Protein, 0 of 150 grams'],
    [149, 149 / 300, 'Protein, 149 of 150 grams'],
    [150, 0.5, 'Protein, 150 of 150 grams'],
    [151, 0.5, 'Protein, 151 of 150 grams, 1 over target'],
    [400, 0.5, 'Protein, 400 of 150 grams, 250 over target'],
  ])('places the moon for %d grams of 150', async (value, turn, label) => {
    await render(planet({ value, target: 150 }));

    expect(node('macro-moon-protein')?.props.matrix).toEqual(moonAt(turn));
    expect(node('macro-run-protein')?.props.d).toBe(
      turn > 0 ? orbitArc(0, turn, MACRO_ORBITS[0]) : undefined,
    );
    expect(screen.getByRole('button', { name: label })).toBe(target('protein'));
  });

  it.each<[string, MacroAmount, string]>([
    ['a null target', { value: 80, target: null }, 'Protein, 80 grams, no target'],
    ['a zero target', { value: 80, target: 0 }, 'Protein, 80 grams, no target'],
    ['a negative target', { value: 80, target: -1 }, 'Protein, 80 grams, no target'],
    ['no value', { value: null, target: 150 }, 'Protein, no data'],
    ['a value that is not a number', { value: NaN, target: 150 }, 'Protein, no data'],
  ])('draws no moon with %s but keeps the button', async (_, protein, label) => {
    await render(planet(protein));

    expect(node('macro-moon-protein')).toBeNull();
    expect(node('macro-run-protein')).toBeNull();
    expect(screen.getByRole('button', { name: label })).toBeOnTheScreen();
  });

  it.each<[MacroKey, number]>([
    ['carbs', 200],
    ['carbs', 400],
    ['fat', 400],
    ['fat', 800],
  ])(
    'selects the moon under the press, not the %s target over it, at width %i',
    async (over, width) => {
      await render(planet(HALF));
      await layOut(width);
      const { x, y } = onProteinMoon(over, width);

      await fireEvent.press(target(over), { nativeEvent: { locationX: x, locationY: y } });
      expect(onSelect).toHaveBeenLastCalledWith('protein');

      // The same press as a click on the web clears it again.
      await fireEvent.press(target(over), {
        nativeEvent: { locationX: undefined, locationY: undefined, offsetX: x, offsetY: y, detail: 1 },
      });
      expect(onSelect).toHaveBeenLastCalledWith(null);
    },
  );

  // `fireEvent.press` adds a point at 0,0 unless the event names its own.
  it.each<[MacroKey, { nativeEvent: object }, MacroKey]>([
    ['fat', { nativeEvent: { locationX: 0, locationY: 0 } }, 'protein'],
    ['fat', { nativeEvent: { locationX: -1, locationY: 0 } }, 'fat'],
    ['fat', { nativeEvent: { locationX: 0, locationY: -1 } }, 'fat'],
    ['protein', { nativeEvent: { locationX: 44, locationY: 44 } }, 'fat'],
    ['protein', { nativeEvent: { locationX: 45, locationY: 44 } }, 'protein'],
    ['protein', { nativeEvent: { locationX: 44, locationY: 45 } }, 'protein'],
    // Keyboard and screen reader.
    ['fat', { nativeEvent: { offsetX: 0, offsetY: 0, detail: 0 } }, 'fat'],
    ['fat', { nativeEvent: { key: 'Enter', locationX: undefined, locationY: undefined } }, 'fat'],
  ])('a press on the %s target with %j selects %s', async (key, event, selected) => {
    await render(planet(HALF));
    await layOut(400);

    await fireEvent.press(target(key), event);

    expect(onSelect).toHaveBeenLastCalledWith(selected);
  });

  it('centres a touch target on its moon, after the tilt', async () => {
    await render(planet(HALF));
    const { left, top } = ReactNative.StyleSheet.flatten(target('protein').props.style);

    expect(parseFloat(left as string)).toBeCloseTo(52.27, 2);
    expect(parseFloat(top as string)).toBeCloseTo(61.23, 2);
  });

  it('keeps the buttons outside the image and gives them the minimum touch size', async () => {
    await render(planet({ value: 75, target: 150 }));

    expect(screen.getByRole('img')).not.toContainElement(target('protein'));
    expect(target('protein')).toHaveStyle({
      width: '11%',
      minWidth: 44,
      minHeight: 44,
    });
  });

  it('draws no orbit without macros', async () => {
    await render(
      <ThemeProvider>
        <DayPlanet calories={1200} target={2000} />
      </ThemeProvider>,
    );

    expect(node('macro-front-protein')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
