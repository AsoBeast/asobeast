import { rankBiasedDistance, topOf } from './rank-biased-overlap';

const TOP = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

const REFERENCE: readonly [string, string[], string[], number][] = [
  ['identical', TOP, TOP, 0],
  ['bottom swap', TOP, [...TOP.slice(0, 8), 'j', 'i'], 0.004783],
  ['new app at 10', TOP, [...TOP.slice(0, 9), 'z'], 0.038742],
  ['top swap', TOP, ['b', 'a', ...TOP.slice(2)], 0.1],
  ['new number one', TOP, ['z', ...TOP.slice(0, 9)], 0.270284],
  ['reversed', TOP, [...TOP].reverse(), 0.488392],
  ['disjoint', TOP, 'klmnopqrst'.split(''), 1],
  ['store listed fewer, same prefix', TOP, TOP.slice(0, 7), 0],
  ['shorter list that changed', TOP, ['a', 'b', 'c', 'd', 'z'], 0.13122],
  [
    'duplicate kept once',
    TOP,
    ['a', 'b', 'a', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'],
    0,
  ],
  [
    'app at 3 leaves, new app at 10',
    ['a', 'b', 'own', 'd', 'e', 'f', 'g', 'h', 'i', 'j'],
    ['a', 'b', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'n'],
    0.125284,
  ],
];

describe('topOf', () => {
  it('keeps the first occurrence of each app within the top 10', () => {
    expect(topOf(['a', 'b', 'a', ...'cdefghijkl'.split('')])).toEqual(TOP);
  });
});

describe('rankBiasedDistance', () => {
  it.each(REFERENCE)('scores %s', (_name, yesterday, today, distance) => {
    expect(rankBiasedDistance(yesterday, today)).toBeCloseTo(distance, 6);
  });

  it('is symmetric', () => {
    for (const [, yesterday, today] of REFERENCE) {
      expect(rankBiasedDistance(today, yesterday)).toBe(
        rankBiasedDistance(yesterday, today),
      );
    }
  });

  it('ranks a top change above a bottom change', () => {
    expect(
      rankBiasedDistance(TOP, ['b', 'a', ...TOP.slice(2)]),
    ).toBeGreaterThan(rankBiasedDistance(TOP, [...TOP.slice(0, 8), 'j', 'i']));
  });

  it('reads only the top 10', () => {
    expect(rankBiasedDistance([...TOP, 'k', 'l'], [...TOP, 'l', 'k'])).toBe(0);
  });

  it('refuses an empty list', () => {
    expect(() => rankBiasedDistance([], TOP)).toThrow(RangeError);
    expect(() => rankBiasedDistance(TOP, [])).toThrow(RangeError);
  });
});
