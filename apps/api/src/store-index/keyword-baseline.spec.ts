import { isMoved, keywordBaseline } from './keyword-baseline';

describe('keywordBaseline', () => {
  it('needs fourteen days', () => {
    expect(keywordBaseline(Array<number>(13).fill(0))).toBeNull();
    expect(keywordBaseline(Array<number>(14).fill(0))).toEqual({
      p80: 0,
      p90: 0,
    });
  });

  it('reads percentiles by nearest rank', () => {
    const distances = Array.from({ length: 20 }, (_, index) => index / 100);
    expect(keywordBaseline(distances.reverse())).toEqual({
      p80: 0.15,
      p90: 0.17,
    });
  });
});

describe('isMoved', () => {
  it('counts a move only past the margin', () => {
    expect(isMoved(0.004783, 0)).toBe(false);
    expect(isMoved(0.038742, 0)).toBe(true);
    expect(isMoved(0.07, 0.05)).toBe(false);
    expect(isMoved(0.0701, 0.05)).toBe(true);
  });
});
