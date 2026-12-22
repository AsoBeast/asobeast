import { historyReachesPastRetention, portfolioIdOf } from './job-pass';

describe('historyReachesPastRetention', () => {
  it('is false at S, whose history stays inside every window', () => {
    expect(historyReachesPastRetention('S')).toBe(false);
  });

  it.each(['M', 'L'] as const)('is true at %s', (size) => {
    expect(historyReachesPastRetention(size)).toBe(true);
  });
});

describe('portfolioIdOf', () => {
  it('names the portfolio workspace at M and L and none at S', () => {
    expect(portfolioIdOf('M')).toBe('bench-M-portfolio');
    expect(portfolioIdOf('L')).toBe('bench-L-portfolio');
    expect(portfolioIdOf('S')).toBeUndefined();
  });
});
