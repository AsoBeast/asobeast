import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { isDatabaseBusy } from '../src/prisma/database-fault';
import { StatementTimeoutError } from '../src/prisma/prisma.errors';
import type { PrismaService } from '../src/prisma/prisma.service';
import { prismaServiceWith } from './helpers/prisma-service';
import { testDb } from './helpers/test-db';

const LIMIT_MS = 200;
const PAST_LIMIT_SECONDS = 1;

describe('Background statement timeout (e2e)', () => {
  const workspace = new WorkspaceContext();
  const opened: PrismaService[] = [];
  const serviceWith = (settings: Record<string, string>) => {
    const service = prismaServiceWith(settings, workspace);
    opened.push(service);
    return service;
  };
  const inBackground = <T>(work: () => Promise<T>) =>
    workspace.run('ws_background', work);
  const inRequest = <T>(work: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      workspace.openRequestScope(() => {
        work().then(resolve, reject);
      });
    });
  const limitOf = async (service: PrismaService) => {
    const [{ limit }] = await service.$queryRaw<{ limit: string }[]>`
      SELECT current_setting('statement_timeout') AS "limit"`;
    return limit;
  };

  afterAll(async () => {
    await Promise.all(opened.map((service) => service.onApplicationShutdown()));
  });

  it('stops a background statement at the limit', async () => {
    const service = serviceWith({
      BACKGROUND_STATEMENT_TIMEOUT_MS: String(LIMIT_MS),
    });

    await expect(
      inBackground(
        () =>
          service.$queryRaw`SELECT 1 AS done FROM pg_sleep(${PAST_LIMIT_SECONDS}::double precision)`,
      ),
    ).rejects.toBeInstanceOf(StatementTimeoutError);
  });

  it('stops a statement inside a background transaction at the limit', async () => {
    const service = serviceWith({
      BACKGROUND_STATEMENT_TIMEOUT_MS: String(LIMIT_MS),
    });

    await expect(
      inBackground(() =>
        service.withTransaction(
          (tx) =>
            tx.$queryRaw`SELECT 1 AS done FROM pg_sleep(${PAST_LIMIT_SECONDS}::double precision)`,
        ),
      ),
    ).rejects.toBeInstanceOf(StatementTimeoutError);
  });

  it('gives a background transaction no longer than it asked for', async () => {
    const service = serviceWith({});

    const outcome = inBackground(() =>
      service.withTransaction(
        async (tx) => {
          await tx.$queryRaw`SELECT 1 AS done FROM pg_sleep(0.4)`;
          await tx.$queryRaw`SELECT 1 AS done FROM pg_sleep(0.4)`;
        },
        { timeout: 300 },
      ),
    );

    const failure: unknown = await outcome.catch((error: unknown) => error);
    expect(isDatabaseBusy(failure)).toBe(true);
  });

  it('keeps what a background statement wrote after more than twenty seconds', async () => {
    const service = serviceWith({});
    const owner = testDb();
    await owner.$executeRaw`DROP TABLE IF EXISTS slow_background_write`;
    await owner.$executeRaw`CREATE TABLE slow_background_write (id int)`;
    await owner.$executeRaw`GRANT INSERT ON slow_background_write TO asobeast_app`;

    try {
      await inBackground(
        () =>
          service.$executeRaw`INSERT INTO slow_background_write SELECT 1 FROM pg_sleep(20.5)`,
      );

      await expect(
        owner.$queryRaw`SELECT count(*)::int AS rows FROM slow_background_write`,
      ).resolves.toEqual([{ rows: 1 }]);
    } finally {
      await owner.$executeRaw`DROP TABLE slow_background_write`.finally(() =>
        owner.$disconnect(),
      );
    }
  }, 40_000);

  it('allows a background statement five minutes by default', async () => {
    const service = serviceWith({});

    await expect(inBackground(() => limitOf(service))).resolves.toBe('5min');
  });

  it('keeps the shorter limit of a request', async () => {
    const service = serviceWith({});

    await expect(inRequest(() => limitOf(service))).resolves.toBe('20s');
  });

  it('leaves a background statement to the database when it is turned off', async () => {
    const service = serviceWith({ BACKGROUND_STATEMENT_TIMEOUT_MS: '0' });

    await expect(inBackground(() => limitOf(service))).resolves.toBe('0');
  });
});
