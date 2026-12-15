import { BENCH_SEED_DEFAULT, parseBenchSeed } from './bench-sql';

describe('parseBenchSeed', () => {
  it('defaults when unset', () => {
    expect(parseBenchSeed(undefined)).toBe(BENCH_SEED_DEFAULT);
    expect(parseBenchSeed('')).toBe(BENCH_SEED_DEFAULT);
  });

  it.each(['7', '-2147483648', '2147483647'])('accepts %s', (raw) => {
    expect(parseBenchSeed(raw)).toBe(Number(raw));
  });

  it.each(['2147483648', '-2147483649', '1.5', 'x'])('refuses %s', (raw) => {
    expect(() => parseBenchSeed(raw)).toThrow(
      'BENCH_SEED must be a 32 bit integer',
    );
  });
});
