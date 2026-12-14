import { historyReachesPastRetention } from './job-pass';

describe('historyReachesPastRetention', () => {
  it('is false at S, whose history stays inside every window', () => {
    expect(historyReachesPastRetention('S')).toBe(false);
  });

  it.each(['M', 'L'] as const)('is true at %s', (size) => {
    expect(historyReachesPastRetention(size)).toBe(true);
  });
});
