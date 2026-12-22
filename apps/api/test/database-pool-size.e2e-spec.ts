import { ConfigService } from '@nestjs/config';
import type { IsolationMonitor } from '../src/common/tenancy/isolation-monitor.service';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { validateEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';

const POOL_MAX = 3;
const READS = 8;
const HOLD_SECONDS = 0.3;

const isolation = { inspect: () => undefined } as unknown as IsolationMonitor;

describe('Database pool size (e2e)', () => {
  it('opens no more connections than DATABASE_POOL_MAX', async () => {
    const config = new ConfigService(
      validateEnv({ ...process.env, DATABASE_POOL_MAX: String(POOL_MAX) }),
    );
    const prisma = new PrismaService(config, new WorkspaceContext(), isolation);
    try {
      const reads = await Promise.all(
        Array.from(
          { length: READS },
          () =>
            prisma.$queryRaw<{ pid: number }[]>`
            SELECT pg_backend_pid() AS pid, pg_sleep(${HOLD_SECONDS})::text`,
        ),
      );
      const backends = new Set(reads.map(([{ pid }]) => pid));
      expect(backends.size).toBe(POOL_MAX);
    } finally {
      await prisma.$disconnect();
    }
  });
});
