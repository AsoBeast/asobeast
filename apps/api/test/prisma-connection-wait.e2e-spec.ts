import { execSync } from 'child_process';
import { join } from 'path';
import { prismaServiceWith } from './helpers/prisma-service';

const POOL_SIZE = 10;
const HELD_SECONDS = 2.6;

describe('Queries waiting for a free database connection (e2e)', () => {
  jest.setTimeout(30_000);

  const prisma = prismaServiceWith({ DATABASE_POOL_MAX: String(POOL_SIZE) });

  beforeAll(() => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
  });

  afterAll(async () => {
    await prisma.onApplicationShutdown();
  });

  it('wait out a burst that holds every connection for longer than two seconds', async () => {
    const burst = Array.from(
      { length: POOL_SIZE * 2 },
      () =>
        prisma.$queryRaw`SELECT 1 AS done FROM pg_sleep(${HELD_SECONDS}::double precision)`,
    );

    await expect(Promise.all(burst)).resolves.toHaveLength(POOL_SIZE * 2);
  });
});
