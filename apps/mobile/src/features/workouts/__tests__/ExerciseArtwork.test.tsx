import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { PALETTES } from '@/ui/tokens';

import { ExerciseArtwork } from '../ExerciseArtwork';
import type { ExerciseEquipment, ExerciseMuscleGroup } from '../exercise-artwork';

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const wrapper = ({ children }: { children: ReactNode }) => (
  <ThemeProvider>{children}</ThemeProvider>
);

type Node = { props: Record<string, unknown>; children: (Node | string)[] | null };

/** Every stroke and fill the drawing paints with. */
function paints(node: Node): unknown[] {
  const own = [node.props.stroke, node.props.fill]
    .map((paint) => (paint as { payload?: unknown } | null | undefined)?.payload)
    .filter((payload) => payload !== undefined);
  return own.concat(
    ...(node.children ?? []).map((child) => (typeof child === 'string' ? [] : paints(child))),
  );
}

const GLYPHS: [string, ExerciseMuscleGroup, ExerciseEquipment][] = [
  ['cardio', 'cardio', 'bodyweight'],
  ['cardio', 'legs', 'cardio_machine'],
  ['freeweight', 'chest', 'barbell'],
  ['freeweight', 'arms', 'dumbbell'],
  ['rig', 'back', 'cable'],
  ['rig', 'legs', 'machine'],
  ['rig', 'shoulders', 'band'],
  ['observatory', 'core', 'bodyweight'],
  ['observatory', 'full_body', 'kettlebell'],
];

describe.each(['light', 'dark'] as const)('ExerciseArtwork, %s theme', (scheme) => {
  const ink = PALETTES[scheme === 'light' ? 'aphelion' : 'umbra'].ink;

  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue(scheme);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('tints the asset of a standard slug in ink, with no color bar', async () => {
    await render(
      <ExerciseArtwork
        testID="art"
        slug="barbell-bench-press"
        muscleGroup="chest"
        equipment="barbell"
      />,
      { wrapper },
    );

    expect(screen.getByTestId('art-image')).toHaveProp('tintColor', ink);
    expect(screen.queryByTestId('art-bar')).toBeNull();
    expect(screen.queryByTestId(/^custom-artwork-svg-/)).toBeNull();
  });

  it.each(GLYPHS)('draws the %s glyph of %s with %s in ink only', async (family, group, gear) => {
    await render(<ExerciseArtwork testID="art" slug={null} muscleGroup={group} equipment={gear} />, {
      wrapper,
    });

    const glyph = screen.getByTestId(`custom-artwork-svg-${family}`);
    const used = paints(glyph as unknown as Node);
    // react-native-svg gives black to nodes with no fill of their own, such as lines.
    const set = new Set(used);
    set.delete(ReactNative.processColor('black'));
    expect(set).toEqual(new Set([ReactNative.processColor(ink)]));
    expect(screen.queryByTestId('art-image')).toBeNull();
  });

  it('draws the glyph for an unknown or missing slug', async () => {
    await render(
      <>
        <ExerciseArtwork slug="my-own-press" muscleGroup="chest" equipment="barbell" />
        <ExerciseArtwork slug={undefined} muscleGroup="back" equipment="cable" />
      </>,
      { wrapper },
    );

    expect(screen.getByTestId('custom-artwork-svg-freeweight')).toBeTruthy();
    expect(screen.getByTestId('custom-artwork-svg-rig')).toBeTruthy();
  });
});
