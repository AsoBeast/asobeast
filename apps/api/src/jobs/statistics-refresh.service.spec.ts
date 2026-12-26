import { Logger } from '@nestjs/common';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import { StatisticsRefresh } from './statistics-refresh.service';

const named = (...names: string[]) => names.map((name) => ({ name }));

describe('StatisticsRefresh', () => {
  const build = () => {
    const tx = { $executeRaw: jest.fn().mockResolvedValue(0) };
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      withTransaction: jest.fn((run: (client: typeof tx) => Promise<void>) =>
        run(tx),
      ),
    };
    const refresh = new StatisticsRefresh(
      prisma as unknown as PrismaService,
      new CrossTenantAccess(new WorkspaceContext()),
    );
    const log = jest.spyOn(Logger.prototype, 'log').mockReturnValue();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const error = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    return { refresh, prisma, log, warn, error };
  };

  afterEach(() => jest.restoreAllMocks());

  it('stays silent when every table has an analyze record', async () => {
    const { refresh, prisma, log, warn } = build();

    await refresh.refresh();

    expect(prisma.withTransaction).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('names the tables it analyzed', async () => {
    const { refresh, prisma, log, warn } = build();
    prisma.$queryRaw.mockResolvedValueOnce(named('SerpEntry', 'AppSnapshot'));

    await refresh.refresh();

    expect(prisma.withTransaction).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(
      'refreshed the planner statistics of SerpEntry, AppSnapshot',
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it('goes on to the next table when one fails', async () => {
    const { refresh, prisma, log, warn, error } = build();
    const failure = new Error('statement timeout');
    prisma.$queryRaw
      .mockResolvedValueOnce(named('SerpEntry', 'AppSnapshot'))
      .mockResolvedValueOnce(named('SerpEntry'));
    prisma.withTransaction.mockRejectedValueOnce(failure);

    await refresh.refresh();

    expect(error).toHaveBeenCalledWith('could not analyze SerpEntry', failure);
    expect(log).toHaveBeenCalledWith(
      'refreshed the planner statistics of AppSnapshot',
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it('tries a table that failed again at the next look', async () => {
    const { refresh, prisma } = build();
    prisma.$queryRaw.mockResolvedValue(named('SerpEntry'));
    prisma.withTransaction.mockRejectedValueOnce(
      new Error('statement timeout'),
    );

    await refresh.refresh();
    await refresh.refresh();

    expect(prisma.withTransaction).toHaveBeenCalledTimes(2);
  });

  it('tries a table that failed again although the server recorded it', async () => {
    const { refresh, prisma, log } = build();
    prisma.$queryRaw.mockResolvedValueOnce(named('SerpEntry'));
    prisma.withTransaction.mockRejectedValueOnce(new Error('connection lost'));

    await refresh.refresh();
    await refresh.refresh();
    await refresh.refresh();

    expect(prisma.withTransaction).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(
      'refreshed the planner statistics of SerpEntry',
    );
  });

  it('leaves a table the server ignored alone until the next start', async () => {
    const { refresh, prisma, warn } = build();
    prisma.$queryRaw.mockResolvedValue(named('SerpEntry'));

    await refresh.refresh();
    await refresh.refresh();

    expect(prisma.withTransaction).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('asks for a manual analyze when the server ignored it', async () => {
    const { refresh, prisma, log, warn } = build();
    prisma.$queryRaw.mockResolvedValue(named('SerpEntry'));

    await refresh.refresh();

    expect(log).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      'PostgreSQL did not analyze SerpEntry, so run ANALYZE; as the owner of the database',
    );
  });

  it('logs a failed look up and never throws', async () => {
    const { refresh, prisma, error } = build();
    const failure = new Error('database is down');
    prisma.$queryRaw.mockRejectedValue(failure);

    await expect(refresh.refresh()).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith('statistics refresh failed', failure);
  });
});
