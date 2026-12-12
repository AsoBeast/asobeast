import { randomBytes } from 'node:crypto';
import { SecretBox } from '../common/crypto/secret-box';
import type { PrismaService } from '../prisma/prisma.service';
import { FunnelSpikesService } from './funnel-spikes.service';
import { StoreFunnelService } from './store-funnel.service';

const NOW = new Date('2026-10-16T12:00:00.000Z');

const range = (firstDate: string | null, lastDate: string | null) => ({
  _min: { date: firstDate && new Date(firstDate) },
  _max: { date: lastDate && new Date(lastDate) },
});

function build(reported = range('2026-01-01', '2026-10-15')) {
  const prisma = {
    app: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'app_1',
        store: 'GOOGLE_PLAY',
        isCompetitor: false,
      }),
    },
    storeReportRequest: {
      findMany: jest.fn().mockResolvedValue([{ appId: 'app_1' }]),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
    storeFunnelDay: {
      groupBy: jest.fn().mockResolvedValue([]),
      aggregate: jest.fn().mockResolvedValue(reported),
    },
  } as unknown as PrismaService;
  const service = new FunnelSpikesService(
    new StoreFunnelService(prisma, new SecretBox(randomBytes(32))),
  );
  return {
    service,
    groupBy: prisma.storeFunnelDay.groupBy as jest.Mock,
    queryRaw: prisma.$queryRaw as jest.Mock,
  };
}

describe('FunnelSpikesService', () => {
  it('reads the market and the days the app reported once, as far back as the judge looks', async () => {
    const { service, groupBy } = build();

    await service.report('app_1', { country: 'de', days: 90 }, NOW);

    const date = { gte: new Date('2026-02-24T00:00:00.000Z') };
    expect(groupBy).toHaveBeenCalledTimes(2);
    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { appId: 'app_1', date, country: 'de' },
      }),
    );
    expect(groupBy).toHaveBeenCalledWith({
      by: ['date'],
      where: { appId: 'app_1', date, territory: { not: 'all' } },
    });
  });

  it('reads every scope as far back as the alerts of the first judged day look', async () => {
    const { service, groupBy, queryRaw } = build();

    await service.everyScope(
      { id: 'app_1', store: 'APP_STORE', country: 'us' },
      '2026-10-01',
      '2026-01-01',
    );

    const from = new Date('2026-05-30T00:00:00.000Z');
    expect(queryRaw).toHaveBeenCalledWith(expect.anything(), 'app_1', from);
    expect(groupBy).toHaveBeenCalledWith({
      by: ['date'],
      where: { appId: 'app_1', date: { gte: from } },
    });
  });

  it('has judged nothing before the console reported a day', async () => {
    const { service } = build(range(null, null));

    await expect(
      service.report('app_1', { days: 90 }, NOW),
    ).resolves.toMatchObject({
      connected: true,
      judgedThrough: null,
      spikes: [],
    });
  });
});
