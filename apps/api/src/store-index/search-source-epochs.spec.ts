import { Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProxyPoolConfig } from '../store-providers/egress/proxy-pool.config';
import { SearchSourceEpochs } from './search-source-epochs';

const NOW = new Date('2026-12-10T00:30:00.000Z');

const build = (
  stored: Partial<Record<Store, string>>,
  provider: 'none' | 'webshare' = 'none',
) => {
  const newest = { ...stored };
  const findFirst = jest.fn(({ where }: { where: { store: Store } }) =>
    Promise.resolve(
      newest[where.store] === undefined
        ? null
        : { store: where.store, source: newest[where.store] },
    ),
  );
  const create = jest.fn(
    ({ data }: { data: { store: Store; source: string } }) => {
      newest[data.store] = data.source;
      return Promise.resolve(undefined);
    },
  );
  const executeRaw = jest.fn().mockResolvedValue(1);
  const tx = {
    searchSourceEpoch: { findFirst, create },
    $executeRaw: executeRaw,
  };
  const prisma = {
    withTransaction: jest.fn((run: (client: typeof tx) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const epochs = new SearchSourceEpochs(
    prisma as unknown as PrismaService,
    { provider } as unknown as ProxyPoolConfig,
  );
  const created = () =>
    create.mock.calls.map(([args]: [{ data: unknown }]) => args.data);
  return { epochs, findFirst, create, created, executeRaw };
};

describe('SearchSourceEpochs', () => {
  afterEach(() => jest.restoreAllMocks());

  it('records both stores on a first start', async () => {
    const { epochs, created } = build({});
    await epochs.record(NOW);
    expect(created()).toEqual([
      { store: 'APP_STORE', source: 'app_store:1:direct', firstSeenAt: NOW },
      {
        store: 'GOOGLE_PLAY',
        source: 'google_play:1:direct',
        firstSeenAt: NOW,
      },
    ]);
  });

  it('records nothing when the source is unchanged', async () => {
    const { epochs, create } = build({
      APP_STORE: 'app_store:1:direct',
      GOOGLE_PLAY: 'google_play:1:direct',
    });
    await epochs.record(NOW);
    expect(create).not.toHaveBeenCalled();
  });

  it('records a store whose revision changed', async () => {
    const { epochs, created } = build({
      APP_STORE: 'app_store:0:direct',
      GOOGLE_PLAY: 'google_play:1:direct',
    });
    await epochs.record(NOW);
    expect(created()).toEqual([
      { store: 'APP_STORE', source: 'app_store:1:direct', firstSeenAt: NOW },
    ]);
  });

  it('records a change of egress', async () => {
    const { epochs, created } = build(
      { APP_STORE: 'app_store:1:direct', GOOGLE_PLAY: 'google_play:1:direct' },
      'webshare',
    );
    await epochs.record(NOW);
    expect(created()).toEqual([
      { store: 'APP_STORE', source: 'app_store:1:proxy', firstSeenAt: NOW },
      { store: 'GOOGLE_PLAY', source: 'google_play:1:proxy', firstSeenAt: NOW },
    ]);
  });

  it('reads the newest epoch of each store', async () => {
    const { epochs, findFirst } = build({});
    await epochs.record(NOW);
    expect(findFirst).toHaveBeenCalledWith({
      where: { store: 'APP_STORE' },
      orderBy: { firstSeenAt: 'desc' },
      select: { source: true },
    });
  });

  it('serializes the read and the write behind one lock', async () => {
    const { epochs, executeRaw, findFirst } = build({});
    await epochs.record(NOW);
    const [strings] = executeRaw.mock.calls[0] as [TemplateStringsArray];
    expect(strings.join('?')).toContain('pg_advisory_xact_lock');
    expect(executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      findFirst.mock.invocationCallOrder[0],
    );
  });

  it('dates a change to the start whose record failed', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    jest.useFakeTimers({ now: new Date('2026-12-08T14:00:00.000Z') });
    const { epochs, findFirst, created } = build({
      APP_STORE: 'app_store:0:direct',
      GOOGLE_PLAY: 'google_play:1:direct',
    });
    findFirst.mockRejectedValueOnce(new Error('database is away'));
    await epochs.onApplicationBootstrap();
    jest.useRealTimers();
    await epochs.record(NOW);
    await epochs.record(new Date('2026-12-11T00:30:00.000Z'));
    expect(created()).toEqual([
      {
        store: 'APP_STORE',
        source: 'app_store:1:direct',
        firstSeenAt: new Date('2026-12-08T14:00:00.000Z'),
      },
    ]);
  });

  it('never fails the start', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const { epochs, findFirst } = build({});
    findFirst.mockRejectedValue(new Error('database is away'));
    await expect(epochs.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'could not record the search source of this start',
      expect.objectContaining({ message: 'database is away' }),
    );
  });
});
