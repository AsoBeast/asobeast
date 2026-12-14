import { assertBenchDatabase } from './bench-database';

describe('assertBenchDatabase', () => {
  it('returns a url whose database ends in _bench', () => {
    const url = 'postgresql://a:b@localhost:5434/asobeast_bench?schema=public';
    expect(assertBenchDatabase(url)).toBe(url);
  });

  it.each([
    undefined,
    '',
    'postgresql://a:b@localhost:5433/asobeast',
    'postgresql://a:b@localhost:5433/asobeast_bench_copy',
  ])('refuses %p', (url) => {
    expect(() => assertBenchDatabase(url)).toThrow(
      'must name a database ending in _bench',
    );
  });
});
