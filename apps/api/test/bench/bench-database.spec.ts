import {
  assertBenchDatabase,
  assertConnectedBenchDatabase,
} from './bench-database';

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
    'postgresql://a:b@localhost:5433/asobeast#x_bench',
  ])('refuses %p', (url) => {
    expect(() => assertBenchDatabase(url)).toThrow(
      'must name a database ending in _bench',
    );
  });
});

describe('assertConnectedBenchDatabase', () => {
  const connectedTo = (name: string) => ({
    query: () => Promise.resolve({ rows: [{ name }] }),
  });

  it('accepts a connection to a database ending in _bench', async () => {
    await expect(
      assertConnectedBenchDatabase(connectedTo('asobeast_bench')),
    ).resolves.toBeUndefined();
  });

  it('refuses a connection that reached another database', async () => {
    await expect(
      assertConnectedBenchDatabase(connectedTo('asobeast')),
    ).rejects.toThrow('must name a database ending in _bench');
  });
});
