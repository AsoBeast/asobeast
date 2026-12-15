import { declineStatistic } from './decline-statistic';

describe('declineStatistic', () => {
  it('divides the drop of the means by the standard error of their difference', () => {
    expect(
      declineStatistic([5, 5, 5, 4, 4, 4], [4, 4, 4, 4, 4, 4]),
    ).toBeCloseTo(0.5 / Math.sqrt(0.3 / 6), 10);
  });

  it('weighs each sample by its own spread and size', () => {
    expect(declineStatistic([3, 1, 5, 3], [2, 2, 2, 3, 1, 2])).toBeCloseTo(
      (3 - 2) / Math.sqrt(8 / 3 / 4 + 0.4 / 6),
      10,
    );
  });

  it('is infinite for a drop between two samples without spread', () => {
    expect(declineStatistic([5, 5], [1, 1])).toBe(Number.POSITIVE_INFINITY);
    expect(declineStatistic([1, 1], [5, 5])).toBe(Number.NEGATIVE_INFINITY);
  });

  it('is zero when nothing moved', () => {
    expect(declineStatistic([4, 4], [4, 4])).toBe(0);
    expect(declineStatistic([5, 3], [3, 5])).toBe(0);
  });
});
