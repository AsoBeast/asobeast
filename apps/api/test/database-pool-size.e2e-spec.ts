import { prismaServiceWith } from './helpers/prisma-service';

const POOL_MAX = 3;
const READS = 8;
const HOLD_SECONDS = 0.3;

describe('Database pool size (e2e)', () => {
  it('opens no more connections than DATABASE_POOL_MAX', async () => {
    const prisma = prismaServiceWith({ DATABASE_POOL_MAX: String(POOL_MAX) });
    try {
      const reads = await Promise.all(
        Array.from(
          { length: READS },
          () =>
            prisma.$queryRaw<{ pid: number }[]>`
              SELECT pg_backend_pid() AS pid
              FROM pg_sleep(${HOLD_SECONDS}::double precision)`,
        ),
      );

      const backends = new Set(reads.map(([{ pid }]) => pid));
      expect(backends.size).toBe(POOL_MAX);
    } finally {
      await prisma.onApplicationShutdown();
    }
  });
});
