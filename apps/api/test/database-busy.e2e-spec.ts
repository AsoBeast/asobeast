import './helpers/enable-auth';
import { ApiErrorEnvelope } from '@asobeast/shared';
import { Client } from 'pg';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { DatabaseBusyError } from '../src/prisma/prisma.errors';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  backendsWaitingOn,
  holdTable,
  release,
  startStatementLimitStack,
  within,
  type StatementLimitStack,
} from './helpers/statement-limit';

const POOL_SIZE = 10;
const CONNECTION_WAIT_MS = 10_000;
const ANSWER_DEADLINE_MS = CONNECTION_WAIT_MS + 5_000;
const FILL_DEADLINE_MS = 5_000;
const SHORT_TRANSACTION_MS = 200;
const OUTLASTING_SLEEP_SECONDS = 1;

async function untilWaitingOnApp(expected: number): Promise<void> {
  const observer = new Client({ connectionString: process.env.DATABASE_URL });
  await observer.connect();
  try {
    await pollWaiting(observer, expected);
  } finally {
    await observer.end();
  }
}

async function pollWaiting(observer: Client, expected: number): Promise<void> {
  const deadline = Date.now() + FILL_DEADLINE_MS;
  while ((await backendsWaitingOn(observer, 'App')) < expected) {
    if (Date.now() > deadline) {
      throw new Error(`fewer than ${expected} backends waited on the lock`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

function inRequest<T>(
  workspace: WorkspaceContext,
  work: () => Promise<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    workspace.openRequestScope(() => {
      work().then(resolve, reject);
    });
  });
}

describe('Database capacity refusals (e2e)', () => {
  let stack: StatementLimitStack;

  beforeAll(async () => {
    stack = await startStatementLimitStack(0);
  });

  afterAll(async () => {
    await stack.close();
  });

  it(
    'answers 503 with a wait when no connection frees in time',
    async () => {
      const service = stack.app.get(PrismaService);
      const workspace = stack.app.get(WorkspaceContext);
      const holder = await holdTable('App');
      const occupants = Array.from({ length: POOL_SIZE }, () =>
        workspace.run(DEFAULT_WORKSPACE_ID, () => service.app.findMany()),
      );
      try {
        await untilWaitingOnApp(POOL_SIZE);
        const response = await within(
          stack.agent.get('/apps'),
          ANSWER_DEADLINE_MS,
        );
        const body = response.body as ApiErrorEnvelope;
        expect(response.status).toBe(503);
        expect(body.message).toMatch(/busy/);
        expect(body.retryAfterSeconds).toBeGreaterThan(0);
        expect(response.headers['retry-after']).toBe(
          String(body.retryAfterSeconds),
        );
      } finally {
        await release(holder);
      }
      await expect(Promise.all(occupants)).resolves.toHaveLength(POOL_SIZE);
      await within(stack.agent.get('/apps'), ANSWER_DEADLINE_MS).expect(200);
    },
    ANSWER_DEADLINE_MS * 2,
  );

  it('refuses a request transaction that outlived its timeout as busy', async () => {
    const service = stack.app.get(PrismaService);
    const workspace = stack.app.get(WorkspaceContext);
    const outlast = () =>
      workspace.run(DEFAULT_WORKSPACE_ID, () =>
        service.withTransaction(
          async (tx) => {
            await tx.$executeRaw`SELECT pg_sleep(${OUTLASTING_SLEEP_SECONDS})`;
            return tx.app.count();
          },
          { timeout: SHORT_TRANSACTION_MS },
        ),
      );

    await expect(inRequest(workspace, outlast)).rejects.toBeInstanceOf(
      DatabaseBusyError,
    );
    await expect(outlast()).rejects.toMatchObject({ code: 'P2028' });
    expect(await stack.prisma.app.count({ where: { id: stack.appId } })).toBe(
      1,
    );
  });
});
