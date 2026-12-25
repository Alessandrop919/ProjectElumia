import { act, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import * as ReactNative from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { type SetStar, SetStars, type SetStarsProps } from '@/ui/celestial/SetStars';
import * as motion from '@/ui/motion';

const stars = (props: SetStarsProps) => (
  <ThemeProvider>
    <SetStars {...props} />
  </ThemeProvider>
);

const open: SetStar = { weight: 60, reps: 8, done: false };
const done: SetStar = { weight: 60, reps: 8, done: true };

const label = () => screen.getByRole('img').props['aria-label'];
const lit = () => screen.queryAllByTestId(/^set-star-lit-/);
const openNodes = () => screen.queryAllByTestId(/^set-star-open-/);
const links = () => screen.queryAllByTestId(/^set-star-link-/);
const solid = (id: string) =>
  screen.getByTestId(`set-star-link-${id}`).props.strokeDasharray === undefined;
const node = (id: string) => screen.getByTestId(`set-star-lit-${id}`);
// react-native-svg turns `transform` into `[scaleX, 0, 0, scaleY, x, y]`.
const matrix = (id: string) => node(id).props.matrix;
const scaleOf = (id: string) => matrix(id)[0];
// `scheduleOnRN` is a microtask, which the fake timers hold back.
const settle = () => act(() => jest.runOnlyPendingTimers());

describe('SetStars', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    // The Reanimated mock never runs reactions: run it after each render, as a settled timing.
    jest.spyOn(Reanimated, 'useAnimatedReaction').mockImplementation((prepare, react) => {
      useEffect(() => react(prepare(), null));
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each<[string, SetStar[][], string, number]>([
    ['no exercise', [], '0 of 0 sets done', 0],
    ['an empty exercise', [[]], '0 of 0 sets done', 0],
    ['one open set', [[open]], '0 of 1 set done', 1],
    ['one done set', [[done]], '1 of 1 set done', 1],
    ['an empty exercise between two', [[done], [], [open]], '1 of 2 sets done', 2],
  ])('draws %s with no line', async (_, groups, text, count) => {
    await render(stars({ groups }));

    expect(label()).toBe(text);
    expect(lit().length + openNodes().length).toBe(count);
    expect(links()).toHaveLength(0);
  });

  it('lights every set and joins only neighbours of one exercise when all are done', async () => {
    await render(stars({ groups: [[done, done, done], [done, done]] }));

    expect(label()).toBe('5 of 5 sets done');
    expect(lit()).toHaveLength(5);
    expect(openNodes()).toHaveLength(0);
    expect(links()).toHaveLength(3);
    expect(screen.queryByTestId('set-star-link-1-0')).toBeNull();
    expect(['0-1', '0-2', '1-1'].map(solid)).toEqual([true, true, true]);
  });

  it('draws a solid line only between two completed neighbours', async () => {
    await render(stars({ groups: [[done, done, open, done, open, open]] }));

    expect(['0-1', '0-2', '0-3', '0-4', '0-5'].map(solid)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it('keeps sets without volume at mid height', async () => {
    await render(stars({ groups: [[{ done: true }, { done: true }]] }));

    expect(matrix('0-0')).toEqual([1, 0, 0, 1, 14, 36]);
    expect(matrix('0-1')).toEqual([1, 0, 0, 1, 306, 36]);
  });

  it.each<[string, SetStar]>([
    ['weight', { weight: 80, reps: 8, done: true }],
    ['repetitions', { weight: 60, reps: 12, done: true }],
  ])('draws the set with more %s higher', async (_, heavier) => {
    await render(stars({ groups: [[done, heavier]] }));

    expect(matrix('0-1')[5]).toBeLessThan(matrix('0-0')[5]);
  });

  it('outlines only the current set, and not once it is done', async () => {
    await render(stars({ groups: [[open, open]], current: { group: 0, set: 1 } }));
    const stroke = (id: string) => screen.getByTestId(`set-star-open-${id}`).props.stroke;

    expect(stroke('0-1')).not.toEqual(stroke('0-0'));
    expect(screen.getByTestId('set-star-open-0-1')).toHaveProp('r', 4.5);
    expect(screen.getByTestId('set-star-open-0-0')).toHaveProp('r', 3);

    await screen.rerender(stars({ groups: [[open, done]], current: { group: 0, set: 1 } }));

    expect(screen.queryByTestId('set-star-open-0-1')).toBeNull();
    expect(node('0-1')).toBeOnTheScreen();
  });

  it('does not light up on the first render', async () => {
    const move = jest.spyOn(motion, 'moveTo');
    await render(stars({ groups: [[done]] }));

    expect(node('0-0')).toHaveProp('opacity', 1);
    expect(move).not.toHaveBeenCalledWith(0, 'selection');
  });

  it('lights up when a set becomes done, and again after an undo', async () => {
    const move = jest.spyOn(motion, 'moveTo');
    await render(stars({ groups: [[open]] }));

    for (let time = 0; time < 2; time += 1) {
      await screen.rerender(stars({ groups: [[done]] }));
      expect(node('0-0')).toHaveProp('opacity', 0);
      expect(scaleOf('0-0')).toBeCloseTo(2.6);

      await settle();
      expect(move).toHaveBeenLastCalledWith(1, 'selection');
      expect(node('0-0')).toHaveProp('opacity', 1);
      expect(scaleOf('0-0')).toBe(1);

      await screen.rerender(stars({ groups: [[open]] }));
      await settle();
      expect(lit()).toHaveLength(0);
    }
  });

  it('jumps to the lit star with reduce motion', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await render(stars({ groups: [[open]] }));
    await screen.rerender(stars({ groups: [[done]] }));

    expect(node('0-0')).toHaveProp('opacity', 1);
    expect(scaleOf('0-0')).toBe(1);
  });

  it('does not light up a done set that moves when another is removed', async () => {
    await render(
      stars({
        groups: [
          [
            { id: 'a', done: false },
            { id: 'b', done: true },
          ],
        ],
      }),
    );
    await screen.rerender(stars({ groups: [[{ id: 'b', done: true }]] }));

    expect(node('0-0')).toHaveProp('opacity', 1);
  });
});
