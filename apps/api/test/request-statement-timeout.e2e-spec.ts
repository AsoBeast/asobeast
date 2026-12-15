import './helpers/enable-auth';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  backendsWaitingOn,
  expectStatementRefusal,
  holdTable,
  release,
  startStatementLimitStack,
  within,
  type StatementLimitStack,
} from './helpers/statement-limit';

const STATEMENT_LIMIT_MS = 1_000;
const ANSWER_DEADLINE_MS = STATEMENT_LIMIT_MS + 4_000;
const BACKGROUND_WAIT_MS = STATEMENT_LIMIT_MS * 3;

describe('Request statement timeout (e2e)', () => {
  let stack: StatementLimitStack;

  beforeAll(async () => {
    stack = await startStatementLimitStack(STATEMENT_LIMIT_MS);
  });

  afterAll(async () => {
    await stack.close();
  });

  it('cuts a read a request waits on at the limit and frees its backend', async () => {
    const holder = await holdTable('App');
    try {
      const startedAt = Date.now();
      const response = await within(
        stack.agent.get('/apps'),
        ANSWER_DEADLINE_MS,
      );
      expectStatementRefusal(response);
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(STATEMENT_LIMIT_MS);
      expect(await backendsWaitingOn(holder, 'App')).toBe(0);
    } finally {
      await release(holder);
    }
    await within(stack.agent.get('/apps'), ANSWER_DEADLINE_MS).expect(200);
  });

  it('cuts a statement inside a request transaction and rolls it back', async () => {
    const holder = await holdTable('TrackedKeyword');
    try {
      const response = await within(
        stack.agent.delete(`/apps/${stack.appId}`),
        ANSWER_DEADLINE_MS,
      );
      expectStatementRefusal(response);
      expect(await backendsWaitingOn(holder, 'App')).toBe(0);
    } finally {
      await release(holder);
    }
    expect(await stack.prisma.app.count({ where: { id: stack.appId } })).toBe(
      1,
    );
  });

  it('leaves background work without a request to run past the limit', async () => {
    const service = stack.app.get(PrismaService);
    const workspace = stack.app.get(WorkspaceContext);
    const holder = await holdTable('App');
    let settled = false;
    const read = workspace
      .run(DEFAULT_WORKSPACE_ID, () => service.app.findMany())
      .finally(() => {
        settled = true;
      });
    try {
      await new Promise((resolve) => setTimeout(resolve, BACKGROUND_WAIT_MS));
      expect(settled).toBe(false);
    } finally {
      await release(holder);
    }
    await expect(read).resolves.toBeInstanceOf(Array);
  });
});
