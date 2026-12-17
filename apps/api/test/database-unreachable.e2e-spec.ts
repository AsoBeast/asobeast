import { execSync } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import type { IsolationMonitor } from '../src/common/tenancy/isolation-monitor.service';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import type { Env } from '../src/config/env';
import { isDatabaseUnavailable } from '../src/prisma/database-fault';
import { DatabaseUnreachableError } from '../src/prisma/prisma.errors';
import { PrismaService } from '../src/prisma/prisma.service';

async function refusedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

describe('PrismaService without a database (e2e)', () => {
  const workspace = new WorkspaceContext();
  const serviceAt = (url: string) =>
    new PrismaService(
      {
        get: (key: keyof Env) => (key === 'DATABASE_URL' ? url : 0),
      } as unknown as ConfigService<Env, true>,
      workspace,
      { inspect: jest.fn() } as unknown as IsolationMonitor,
    );
  const neverStarted = jest.fn();
  const inRequest = <T>(work: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      workspace.openRequestScope(() => {
        work().then(resolve, reject);
      });
    });
  const inWorkspace = <T>(work: () => Promise<T>) =>
    workspace.run('ws_unreachable', work);

  describe.each(['127.0.0.1', 'localhost'])('on a refused %s', (host) => {
    let service: PrismaService;

    beforeAll(async () => {
      service = serviceAt(
        `postgresql://postgres@${host}:${await refusedPort()}/none`,
      );
    });

    afterAll(() => service.onApplicationShutdown());

    it.each([
      ['a query', () => service.app.findMany()],
      ['a transaction', () => service.withTransaction(neverStarted)],
    ])('refuses %s of a request and lets a job wait', async (_, work) => {
      await expect(inRequest(() => inWorkspace(work))).rejects.toBeInstanceOf(
        DatabaseUnreachableError,
      );
      await expect(
        inWorkspace(work).catch(isDatabaseUnavailable),
      ).resolves.toBe(true);
      expect(neverStarted).not.toHaveBeenCalled();
    });
  });

  it('keeps a socket failure the work of a transaction raised', async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const service = serviceAt(process.env.DATABASE_URL ?? '');
    const redis = Object.assign(new Error('connect ECONNREFUSED'), {
      code: 'ECONNREFUSED',
    });
    try {
      await expect(
        inWorkspace(() => service.withTransaction(() => Promise.reject(redis))),
      ).rejects.toBe(redis);
    } finally {
      await service.onApplicationShutdown();
    }
  });
});
