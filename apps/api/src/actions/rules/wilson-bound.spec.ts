import { wilsonUpperBound } from './wilson-bound';

describe('wilsonUpperBound', () => {
  it.each([
    [7, 100, 0.1375],
    [0, 100, 0.037],
    [31, 1000, 0.0437],
    [20, 1000, 0.0307],
    [50, 100, 0.5962],
  ])('bounds %i of %i at %d', (successes, trials, bound) => {
    expect(wilsonUpperBound(successes, trials)).toBeCloseTo(bound, 4);
  });

  it('answers one with no trials', () => {
    expect(wilsonUpperBound(0, 0)).toBe(1);
  });

  it('answers one when successes outnumber trials', () => {
    expect(wilsonUpperBound(120, 100)).toBeCloseTo(1, 10);
  });

  it('never passes one', () => {
    expect(wilsonUpperBound(100, 100)).toBeLessThanOrEqual(1);
  });
});
