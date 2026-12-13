import './helpers/enable-auth';
import {
  backendsWaitingOn,
  expectStatementRefusal,
  holdTable,
  release,
  startStatementLimitStack,
  within,
  type StatementLimitStack,
} from './helpers/statement-limit';

const DEFAULT_LIMIT_MS = 20_000;
const ANSWER_DEADLINE_MS = DEFAULT_LIMIT_MS + 5_000;
const CASE_TIMEOUT_MS = ANSWER_DEADLINE_MS + 10_000;

describe('Request statement timeout at its default (e2e)', () => {
  let stack: StatementLimitStack;

  beforeAll(async () => {
    stack = await startStatementLimitStack(undefined);
  });

  afterAll(async () => {
    await stack.close();
  });

  it(
    'answers 503 when a statement reaches the default limit',
    async () => {
      const holder = await holdTable('App');
      try {
        const startedAt = Date.now();
        const response = await within(
          stack.agent.get('/apps'),
          ANSWER_DEADLINE_MS,
        );
        expectStatementRefusal(response);
        expect(Date.now() - startedAt).toBeGreaterThanOrEqual(DEFAULT_LIMIT_MS);
        expect(await backendsWaitingOn(holder, 'App')).toBe(0);
      } finally {
        await release(holder);
      }
    },
    CASE_TIMEOUT_MS,
  );

  it(
    'answers 503 and rolls back when a request transaction reaches the default limit',
    async () => {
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
    },
    CASE_TIMEOUT_MS,
  );
});
