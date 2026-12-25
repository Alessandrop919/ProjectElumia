import { render, screen } from '@testing-library/react-native';

import { AlignmentRing } from '../AlignmentRing';

describe('AlignmentRing', () => {
  it('shows a score of 0 as 0, with no progress arc', async () => {
    await render(<AlignmentRing score={0} delta={null} />);

    expect(screen.getByText('0')).toBeTruthy();
    expect(screen.queryByText('—')).toBeNull();
    expect(screen.queryByTestId('alignment-ring-progress')).toBeNull();
  });

  it('shows a score of 100 as a closed arc', async () => {
    await render(<AlignmentRing score={100} delta={null} />);

    expect(screen.getByText('100')).toBeTruthy();
    // react-native-svg passes an offset of 0 to the host element as null.
    expect(screen.getByTestId('alignment-ring-progress').props.strokeDashoffset ?? 0).toBe(0);
  });

  it('leaves three quarters of the arc undrawn for a score of 25', async () => {
    await render(<AlignmentRing score={25} delta={null} />);

    // Default size 96 gives a radius of 44.
    expect(screen.getByTestId('alignment-ring-progress').props.strokeDashoffset).toBeCloseTo(
      2 * Math.PI * 44 * 0.75,
    );
  });

  it('shows a dash for a missing score, never 0', async () => {
    await render(<AlignmentRing score={null} delta={null} />);

    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.queryByTestId('alignment-ring-progress')).toBeNull();
    expect(
      screen.getByLabelText(
        'Weekly alignment score not available. No comparison with the previous week.',
      ),
    ).toBeTruthy();
  });

  it.each([
    [6, 'Up 6 points from the previous week.'],
    [1, 'Up 1 point from the previous week.'],
    [-4, 'Down 4 points from the previous week.'],
    [0, 'Unchanged from the previous week.'],
    [null, 'No comparison with the previous week.'],
  ])('reads a change of %s as a sentence', async (delta, sentence) => {
    await render(<AlignmentRing score={72} delta={delta} />);

    expect(screen.getByLabelText(`Weekly alignment score 72 out of 100. ${sentence}`)).toBeTruthy();
  });
});
