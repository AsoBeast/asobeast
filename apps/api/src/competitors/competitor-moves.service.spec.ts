import { NotFoundException } from '@nestjs/common';
import { HOME_EVENTS, HOME_LISTING } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';
import { CompetitorMovesService } from './competitor-moves.service';

const NOW = new Date('2026-12-09T08:00:00.000Z');

interface Rows {
  app: { id: string } | null;
  competitors: {
    id: string;
    name: string | null;
    iconUrl: string | null;
    delistedAt: Date | null;
  }[];
  versions: {
    appId: string;
    before: string | null;
    after: string | null;
    capturedAt: Date;
  }[];
  tracked: { keyword: { id: string; text: string; country: string } }[];
}

const fakePrisma = ({
  app = { id: 'you' },
  competitors = [],
  versions = [],
  tracked = [],
}: Partial<Rows> = {}) => ({
  app: {
    findFirst: jest.fn().mockResolvedValue(app),
    findMany: jest.fn().mockResolvedValue(competitors),
  },
  changeEvent: { findMany: jest.fn().mockResolvedValue(versions) },
  appSnapshot: { findMany: jest.fn().mockResolvedValue([]) },
  trackedKeyword: { findMany: jest.fn().mockResolvedValue(tracked) },
  keywordRanking: { findMany: jest.fn().mockResolvedValue([]) },
});

const serviceOf = (prisma: ReturnType<typeof fakePrisma>) =>
  new CompetitorMovesService(prisma as unknown as PrismaService);

const appIdsReadBy = (read: jest.Mock): unknown =>
  (read.mock.calls[0] as [{ where: { appId: unknown } }])[0].where.appId;

const alpha = {
  id: 'alpha',
  name: 'Alpha',
  iconUrl: null,
  delistedAt: null,
};

describe('CompetitorMovesService', () => {
  it('reads the competitors, then their home versions, home snapshots and active keywords', async () => {
    const prisma = fakePrisma({
      competitors: [alpha],
      tracked: [{ keyword: { id: 'k1', text: 'meme maker', country: 'us' } }],
    });

    await serviceOf(prisma).sinceYesterday('you', NOW);

    expect(prisma.app.findFirst).toHaveBeenCalledWith({
      where: { id: 'you' },
      select: { id: true },
    });
    expect(prisma.app.findMany).toHaveBeenCalledWith({
      where: { primaryAppId: 'you' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, iconUrl: true, delistedAt: true },
    });
    expect(prisma.changeEvent.findMany).toHaveBeenCalledWith({
      where: {
        appId: { in: ['alpha'] },
        field: 'version',
        ...HOME_EVENTS,
        capturedAt: {
          gte: new Date('2026-12-08T00:00:00.000Z'),
          lt: new Date('2026-12-10T00:00:00.000Z'),
        },
        after: { not: null },
      },
      orderBy: { capturedAt: 'desc' },
      select: { appId: true, before: true, after: true, capturedAt: true },
    });
    expect(prisma.appSnapshot.findMany).toHaveBeenCalledWith({
      where: {
        appId: { in: ['alpha'] },
        ...HOME_LISTING,
        capturedAt: { gte: new Date('2026-11-09T00:00:00.000Z') },
      },
      select: { appId: true, ratingCount: true, capturedAt: true },
    });
    expect(prisma.trackedKeyword.findMany).toHaveBeenCalledWith({
      where: { appId: 'you', active: true },
      select: { keyword: { select: { id: true, text: true, country: true } } },
    });
    expect(prisma.keywordRanking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: { in: ['you', 'alpha'] },
          keywordId: { in: ['k1'] },
          date: {
            gte: new Date('2026-12-05T00:00:00.000Z'),
            lte: new Date('2026-12-09T00:00:00.000Z'),
          },
        },
      }),
    );
    const everyQuery = [
      prisma.app.findFirst,
      prisma.app.findMany,
      prisma.changeEvent.findMany,
      prisma.appSnapshot.findMany,
      prisma.trackedKeyword.findMany,
      prisma.keywordRanking.findMany,
    ].flatMap((read): unknown[] => read.mock.calls);
    expect(JSON.stringify(everyQuery)).not.toContain('workspaceId');
  });

  it('answers the moves with the day they are counted from', async () => {
    const prisma = fakePrisma({
      competitors: [alpha],
      versions: [
        {
          appId: 'alpha',
          before: '1.0',
          after: '2.0',
          capturedAt: new Date('2026-12-08T03:08:00.000Z'),
        },
      ],
    });

    expect(await serviceOf(prisma).sinceYesterday('you', NOW)).toEqual({
      appId: 'you',
      since: '2026-12-08',
      moves: [
        {
          kind: 'version',
          date: '2026-12-08',
          competitor: { id: 'alpha', name: 'Alpha', iconUrl: null },
          from: '1.0',
          to: '2.0',
        },
      ],
    });
  });

  it('reads no rows of a delisted competitor and still answers its delisting', async () => {
    const prisma = fakePrisma({
      competitors: [
        alpha,
        {
          id: 'delta',
          name: 'Delta',
          iconUrl: null,
          delistedAt: new Date('2026-12-08T04:00:00.000Z'),
        },
      ],
      tracked: [{ keyword: { id: 'k1', text: 'meme maker', country: 'us' } }],
    });

    const answer = await serviceOf(prisma).sinceYesterday('you', NOW);

    expect(answer.moves).toEqual([
      {
        kind: 'delisted',
        date: '2026-12-08',
        competitor: { id: 'delta', name: 'Delta', iconUrl: null },
      },
    ]);
    expect(appIdsReadBy(prisma.changeEvent.findMany)).toEqual({
      in: ['alpha'],
    });
    expect(appIdsReadBy(prisma.appSnapshot.findMany)).toEqual({
      in: ['alpha'],
    });
    expect(appIdsReadBy(prisma.keywordRanking.findMany)).toEqual({
      in: ['you', 'alpha'],
    });
  });

  it('counts a delisting after the reported day as still listed', async () => {
    const prisma = fakePrisma({
      competitors: [
        {
          id: 'delta',
          name: 'Delta',
          iconUrl: null,
          delistedAt: new Date('2026-12-10T00:30:00.000Z'),
        },
      ],
      tracked: [{ keyword: { id: 'k1', text: 'meme maker', country: 'us' } }],
    });

    const answer = await serviceOf(prisma).sinceYesterday('you', NOW);

    expect(answer.moves).toEqual([]);
    expect(appIdsReadBy(prisma.changeEvent.findMany)).toEqual({
      in: ['delta'],
    });
    expect(appIdsReadBy(prisma.appSnapshot.findMany)).toEqual({
      in: ['delta'],
    });
    expect(appIdsReadBy(prisma.keywordRanking.findMany)).toEqual({
      in: ['you', 'delta'],
    });
  });

  it('reads nothing more without competitors', async () => {
    const prisma = fakePrisma();

    expect(await serviceOf(prisma).sinceYesterday('you', NOW)).toEqual({
      appId: 'you',
      since: '2026-12-08',
      moves: [],
    });
    expect(prisma.changeEvent.findMany).not.toHaveBeenCalled();
    expect(prisma.appSnapshot.findMany).not.toHaveBeenCalled();
    expect(prisma.trackedKeyword.findMany).not.toHaveBeenCalled();
    expect(prisma.keywordRanking.findMany).not.toHaveBeenCalled();
  });

  it('answers 404 for an app it cannot see', async () => {
    const prisma = fakePrisma({ app: null });

    await expect(
      serviceOf(prisma).sinceYesterday('elsewhere', NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.app.findMany).not.toHaveBeenCalled();
  });
});
