import { percentile, summarize } from './percentiles';

describe('percentile', () => {
  it('takes the nearest rank', () => {
    expect(percentile([5, 1, 4, 2, 3], 50)).toBe(3);
    expect(
      percentile(
        [
          1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
          100,
        ],
        95,
      ),
    ).toBe(19);
    expect(percentile([7], 95)).toBe(7);
  });

  it('leaves the samples it was given in their order', () => {
    const samples = [3, 1, 2];
    percentile(samples, 50);
    expect(samples).toEqual([3, 1, 2]);
  });

  it('refuses no samples', () => {
    expect(() => percentile([], 50)).toThrow();
  });
});

describe('summarize', () => {
  it('reports the median, the 95th percentile and the slowest sample', () => {
    expect(summarize([4, 1, 3, 2, 9])).toEqual({ p50: 3, p95: 9, max: 9 });
  });
});
