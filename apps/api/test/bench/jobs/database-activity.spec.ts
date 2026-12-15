import { deltaOf, peak } from './database-activity';

describe('peak', () => {
  it('answers the highest sample', () => {
    expect(peak([1, 4, 2])).toBe(4);
  });

  it('answers zero without samples', () => {
    expect(peak([])).toBe(0);
  });
});

describe('deltaOf', () => {
  it('answers the time, WAL and temp bytes between two snapshots', () => {
    expect(
      deltaOf(
        { walBytes: 1000, tempBytes: 50, at: 2000 },
        { walBytes: 4500, tempBytes: 50, at: 2750 },
        3,
      ),
    ).toEqual({ ms: 750, walBytes: 3500, tempBytes: 0, peakConnections: 3 });
  });
});
