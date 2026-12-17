import {
  BENCH_DATABASE_URL,
  BENCH_REDIS_DB,
  BENCH_REDIS_PORT,
  assertBenchDatabase,
  assertConnectedBenchDatabase,
  benchEnvironment,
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
    'postgresql://a:b@localhost:5433/asobeast/ignored_bench',
    'postgresql://a:b@localhost:5433/asobeast/',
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

describe('benchEnvironment', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('points Redis at the bench stack even when the shell names the dev one', () => {
    process.env.DATABASE_URL = BENCH_DATABASE_URL;
    process.env.REDIS_HOST = 'redis.internal';
    process.env.REDIS_PORT = '6380';
    process.env.REDIS_DB = '0';
    benchEnvironment();
    expect([
      process.env.REDIS_HOST,
      process.env.REDIS_PORT,
      process.env.REDIS_DB,
    ]).toEqual(['localhost', BENCH_REDIS_PORT, BENCH_REDIS_DB]);
  });
});
