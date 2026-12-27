import { ReduceMotion, withSpring, withTiming } from 'react-native-reanimated';

import { moveTo, SELECTION_TIMING, SPRING, TOUCH_TIMING } from '@/ui/motion';

// The Reanimated mock has no curve and no frames: record the calls instead.
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  Easing: { bezier: (...points: number[]) => points },
  withSpring: jest.fn(),
  withTiming: jest.fn(),
}));

const CURVE = [0.32, 0.72, 0, 1];

describe('moveTo (DESIGN_SYSTEM.md Section 6)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('uses the spring for "how much" and follows "reduce motion"', () => {
    moveTo(10, 'spring');

    expect(withSpring).toHaveBeenCalledWith(10, SPRING);
    expect(withTiming).not.toHaveBeenCalled();
    expect(SPRING).toEqual({
      stiffness: 100,
      damping: 18,
      mass: 1,
      reduceMotion: ReduceMotion.System,
    });
  });

  it.each([
    ['selection', SELECTION_TIMING, 700],
    ['touch', TOUCH_TIMING, 260],
  ] as const)('times %s and follows "reduce motion"', (kind, config, duration) => {
    moveTo(10, kind);

    expect(withTiming).toHaveBeenCalledWith(10, config);
    expect(withSpring).not.toHaveBeenCalled();
    expect(config).toEqual({ duration, easing: CURVE, reduceMotion: ReduceMotion.System });
  });
});
