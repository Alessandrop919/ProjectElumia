import {
  litPath,
  MACRO_ORBITS,
  moonTurn,
  orbitArc,
  orbitPoint,
  setStarLayout,
  starPath,
  targetShare,
  trendLayout,
} from '../geometry';

const R = 88;
const NOT_FINITE = [NaN, Infinity, -Infinity];

/** Samples the two half ellipses of a lit path, whose ends are (0,-r) and (0,r). */
function outline(path: string, r: number, steps = 4000) {
  const arcs = [...path.matchAll(/A([^,]+),([^ ]+) 0 [01] ([01]) 0,([^AZ]+)/g)];
  expect(arcs).toHaveLength(2);
  return arcs.flatMap(([, rx, ry, sweep, endY]) => {
    expect(Number(ry)).toBe(r);
    const start = Number(endY) > 0 ? -Math.PI / 2 : Math.PI / 2;
    const turn = sweep === '1' ? Math.PI : -Math.PI;
    return Array.from({ length: steps }, (_, i) => {
      const a = start + (turn * i) / steps;
      return { x: Number(rx) * Math.cos(a), y: r * Math.sin(a) };
    });
  });
}

/** Lit share of the disc: shoelace integration of the sampled outline. */
function litArea(share: number) {
  const path = litPath(share, R);
  if (path === '') return 0;
  const points = outline(path, R);
  const twice = points.reduce((sum, p, i) => {
    const next = points[(i + 1) % points.length];
    return sum + p.x * next.y - next.x * p.y;
  }, 0);
  return Math.abs(twice) / 2 / (Math.PI * R * R);
}

describe('targetShare', () => {
  it('divides the value by the target and keeps what is over', () => {
    expect(targetShare(0, 2000)).toBe(0);
    expect(targetShare(1999, 2000)).toBeCloseTo(0.9995, 10);
    expect(targetShare(2000, 2000)).toBe(1);
    expect(targetShare(2001, 2000)).toBeCloseTo(1.0005, 10);
    expect(targetShare(1, 1e-9)).toBeCloseTo(1e9);
  });

  it('floors a negative value at zero', () => {
    expect(targetShare(-1, 2000)).toBe(0);
  });

  it.each([null, undefined, 0, -1, ...NOT_FINITE])('has no value for target %p', (target) => {
    expect(targetShare(100, target)).toBeNull();
  });

  it.each([null, undefined, ...NOT_FINITE])('has no value for value %p', (value) => {
    expect(targetShare(value, 2000)).toBeNull();
  });

  it('has no value when the division overflows', () => {
    expect(targetShare(Number.MAX_VALUE, 0.5)).toBeNull();
  });
});

describe('litPath', () => {
  it.each([0, 0.0005, 0.1, 0.2, 0.3, 0.4, 0.49, 0.5, 0.51, 0.6, 0.7, 0.8, 0.9, 0.9995, 1])(
    'lights exactly the share %p of the disc',
    (share) => {
      expect(litArea(share)).toBeCloseTo(share, 5);
    },
  );

  it('lights from the right side', () => {
    expect(outline(litPath(0.25, R), R).every((p) => p.x >= -1e-9)).toBe(true);
    expect(outline(litPath(0.75, R), R).some((p) => p.x < -1)).toBe(true);
  });

  it('draws nothing at or below zero', () => {
    expect(litPath(0, R)).toBe('');
    expect(litPath(-0.001, R)).toBe('');
    expect(litPath(1e-6, R)).not.toBe('');
  });

  it('keeps the full disc at and above the target', () => {
    const full = litPath(1, R);
    expect(litPath(1.001, R)).toBe(full);
    expect(litPath(3, R)).toBe(full);
    expect(litPath(0.999999, R)).not.toBe(full);
  });

  it.each([null, undefined, ...NOT_FINITE])('draws nothing for %p', (share) => {
    expect(litPath(share, R)).toBe('');
  });
});

describe('starPath', () => {
  it('has its four points at the radius and the waist at a share of it', () => {
    expect(starPath(10, 0.5)).toBe('M0,-10Q5,-5 10,0Q5,5 0,10Q-5,5 -10,0Q-5,-5 0,-10Z');
    expect(starPath(100)).toContain('Q13,-13 100,0');
  });
});

describe('orbits', () => {
  const [protein] = MACRO_ORBITS;

  it('lists protein, carbohydrates and fat from inside to outside', () => {
    expect(MACRO_ORBITS.map(({ rx, ry }) => [rx, ry])).toEqual([
      [122, 31],
      [150, 40],
      [178, 49],
    ]);
  });

  it.each([
    [-0.01, 0],
    [0, 0],
    [0.01, 0.005],
    [0.99, 0.495],
    [1, 0.5],
    [1.01, 0.5],
  ])('moves the moon for share %p to turn %p', (share, turn) => {
    expect(moonTurn(share)).toBeCloseTo(turn, 10);
  });

  it.each([null, undefined, ...NOT_FINITE])('has no moon turn for %p', (share) => {
    expect(moonTurn(share)).toBeNull();
  });

  it.each([
    [0, -122, 0],
    [0.25, 0, 31],
    [0.5, 122, 0],
    [0.75, 0, -31],
  ])('places turn %p on the orbit', (turn, x, y) => {
    const point = orbitPoint(turn, protein)!;
    expect(point.x).toBeCloseTo(x, 8);
    expect(point.y).toBeCloseTo(y, 8);
  });

  it.each(NOT_FINITE)('has no point for turn %p', (turn) => {
    expect(orbitPoint(turn, protein)).toBeNull();
  });

  it('draws the arc between two turns', () => {
    const points = orbitArc(0, 0.5, protein).slice(1).split('L');
    expect(points).toHaveLength(37);
    expect(points[0]).toBe('-122.00,0.00');
    expect(points[36]).toBe('122.00,0.00');
    expect(orbitArc(0, 0.001, protein).split('L')).toHaveLength(3);
  });

  it('draws no empty, reversed or non-finite arc', () => {
    expect(orbitArc(0.2, 0.2, protein)).toBe('');
    expect(orbitArc(0.2, 0.19, protein)).toBe('');
    for (const bad of NOT_FINITE) {
      expect(orbitArc(bad, 0.5, protein)).toBe('');
      expect(orbitArc(0, bad, protein)).toBe('');
    }
  });
});

describe('setStarLayout', () => {
  const set = (weight: number | null, reps: number | null = 1) => ({ weight, reps });

  it('is empty without sets', () => {
    expect(setStarLayout([])).toEqual([]);
    expect(setStarLayout([[]])).toEqual([]);
  });

  it('centres a single set', () => {
    expect(setStarLayout([[set(100)]])).toEqual([{ x: 160, y: 36, group: 0, set: 0 }]);
  });

  it('spans the width and widens the gap between exercises, skipping empty ones', () => {
    const nodes = setStarLayout([[set(1), set(2)], [], [set(3), set(4)]]);
    expect(nodes.map((n) => [n.group, n.set])).toEqual([
      [0, 0],
      [0, 1],
      [2, 0],
      [2, 1],
    ]);
    const step = 292 / 3.7;
    expect(nodes[0].x).toBe(14);
    expect(nodes[1].x - nodes[0].x).toBeCloseTo(step, 8);
    expect(nodes[2].x - nodes[1].x).toBeCloseTo(1.7 * step, 8);
    expect(nodes[3].x).toBeCloseTo(306, 8);
  });

  it('compares volumes only within an exercise', () => {
    const nodes = setStarLayout([
      [set(10, 10), set(20, 10), set(15, 10)],
      [set(500, 10), set(900, 10)],
    ]);
    expect(nodes.map((n) => n.y)).toEqual([56, 16, 36, 56, 16]);
  });

  it('puts equal volumes at mid height', () => {
    expect(setStarLayout([[set(50, 4), set(20, 10)]]).map((n) => n.y)).toEqual([36, 36]);
  });

  it('treats zero as a volume', () => {
    expect(setStarLayout([[set(0, 5), set(10, 5)]]).map((n) => n.y)).toEqual([56, 16]);
    expect(setStarLayout([[set(10, 0), set(10, 5)]]).map((n) => n.y)).toEqual([56, 16]);
  });

  it.each([null, -1, ...NOT_FINITE])(
    'puts a set with weight or reps %p at mid height without moving the others',
    (bad) => {
      for (const invalid of [set(bad, 5), set(5, bad)]) {
        const nodes = setStarLayout([[set(10, 5), invalid, set(20, 5)]]);
        expect(nodes.map((n) => n.y)).toEqual([56, 36, 16]);
      }
    },
  );

  it('keeps sets without any volume at mid height', () => {
    expect(setStarLayout([[set(null), set(null)]]).map((n) => n.y)).toEqual([36, 36]);
  });
});

describe('trendLayout', () => {
  it('is empty without sessions', () => {
    expect(trendLayout([], 2)).toEqual([]);
    expect(trendLayout([null, NaN], 2)).toEqual([]);
  });

  it('centres a single session', () => {
    expect(trendLayout([80], 2)).toEqual([{ index: 0, x: 170, y: 66 }]);
  });

  it('spans the width from oldest to newest, higher values higher', () => {
    const nodes = trendLayout([10, 20, 30], 2);
    expect(nodes.map((n) => n.x)).toEqual([18, 170, 322]);
    expect(nodes[0].y).toBeCloseTo(110 - (2 / 24) * 88, 8);
    expect(nodes[1].y).toBeCloseTo(66, 8);
    expect(nodes[2].y).toBeCloseTo(110 - (22 / 24) * 88, 8);
  });

  it('widens the range by the margin on both sides', () => {
    expect(trendLayout([10, 20, 30], 10).map((n) => n.y)).toEqual([88, 66, 44]);
  });

  it('reaches the top and bottom padding with no margin', () => {
    expect(trendLayout([10, 30], 0).map((n) => n.y)).toEqual([110, 22]);
  });

  // Zero is the limit: just above it, at it, and just below it.
  it.each([60, 2, 0.2, 0.001, 0, -0.001])(
    'keeps equal values level at mid height with a margin of %p',
    (margin) => {
      expect(trendLayout([50, 50], margin).map((n) => n.y)).toEqual([66, 66]);
      expect(trendLayout([50], margin)[0].y).toBe(66);
    },
  );

  it.each([null, undefined, ...NOT_FINITE])('leaves out the value %p', (bad) => {
    expect(trendLayout([50, bad, 50], 2)).toEqual([
      { index: 0, x: 18, y: 66 },
      { index: 2, x: 322, y: 66 },
    ]);
  });
});
