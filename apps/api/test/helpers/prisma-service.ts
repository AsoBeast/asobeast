import { ConfigService } from '@nestjs/config';
import type { IsolationMonitor } from '../../src/common/tenancy/isolation-monitor.service';
import { WorkspaceContext } from '../../src/common/tenancy/workspace-context';
import { type Env, validateEnv } from '../../src/config/env';
import { PrismaService } from '../../src/prisma/prisma.service';

const DEFAULT_LIMITS = {
  BACKGROUND_STATEMENT_TIMEOUT_MS: undefined,
  REQUEST_STATEMENT_TIMEOUT_MS: undefined,
};

export function prismaServiceWith(
  settings: Record<string, string>,
  workspace = new WorkspaceContext(),
): PrismaService {
  return new PrismaService(
    new ConfigService<Env, true>(
      validateEnv({ ...process.env, ...DEFAULT_LIMITS, ...settings }),
    ),
    workspace,
    { inspect: () => undefined } as unknown as IsolationMonitor,
  );
}
