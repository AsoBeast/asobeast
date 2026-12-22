import { ConfigService } from '@nestjs/config';
import type { IsolationMonitor } from '../../src/common/tenancy/isolation-monitor.service';
import { WorkspaceContext } from '../../src/common/tenancy/workspace-context';
import { type Env, validateEnv } from '../../src/config/env';
import { PrismaService } from '../../src/prisma/prisma.service';

export function prismaServiceWith(
  settings: Record<string, string>,
  workspace = new WorkspaceContext(),
): PrismaService {
  return new PrismaService(
    new ConfigService<Env, true>(validateEnv({ ...process.env, ...settings })),
    workspace,
    { inspect: () => undefined } as unknown as IsolationMonitor,
  );
}
