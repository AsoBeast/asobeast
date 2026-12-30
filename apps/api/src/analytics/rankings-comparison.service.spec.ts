import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AnnotationsService } from '../annotations/annotations.service';
import { ChangesService } from '../changes/changes.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  historiesOf,
  historyWindows,
} from '../rankings/check-histories.fixture';
import { RankingsComparisonService } from './rankings-comparison.service';

const day = (key: string) => new Date(`${key}T00:00:00.000Z`);

interface TrackedQuery {
  where: { appId: string };
  select: { keyword?: unknown };
}

interface RankingQuery {
  where: { date?: { gte?: Date; lte?: Date } };
  orderBy?: { date: 'asc' | 'desc' };
}

const build = ({
  checkDays = ['2026-11-30', '2026-11-29', '2026-10-30', '2026-10-28'],
  app = { id: 'app_1' },
  tracked = [{ keywordId: 'kw_1', keyword: { metrics: [], rankings: [] } }],
}: {
  checkDays?: string[];
  app?: { id: string } | null;
  tracked?: { keywordId: string; keyword: { metrics: []; rankings: [] } }[];
} = {}) => {
  const dates = checkDays.map(day).sort((a, b) => b.getTime() - a.getTime());
  const matching = ({ where }: RankingQuery) =>
    dates.filter(
      (date) =>
        (!where.date?.gte || date >= where.date.gte) &&
        (!where.date?.lte || date <= where.date.lte),
    );
  const trackedFindMany = jest.fn((query: TrackedQuery) =>
    Promise.resolve(
      query.select.keyword
        ? tracked
        : [{ keywordId: 'kw_1', createdAt: day('2026-01-01') }],
    ),
  );
  const prisma = {
    app: { findFirst: jest.fn().mockResolvedValue(app) },
    keywordRanking: {
      findFirst: jest.fn((query: RankingQuery) => {
        const hits = matching(query);
        const date = query.orderBy?.date === 'asc' ? hits.at(-1) : hits[0];
        return Promise.resolve(date ? { date } : null);
      }),
      findMany: jest.fn((query: RankingQuery) =>
        Promise.resolve(matching(query).map((date) => ({ date }))),
      ),
    },
    trackedKeyword: { findMany: trackedFindMany },
    $queryRaw: historiesOf(trackedFindMany),
  };
  const changes = { between: jest.fn().mockResolvedValue([]) };
  const annotations = { between: jest.fn().mockResolvedValue([]) };
  const service = new RankingsComparisonService(
    prisma as unknown as PrismaService,
    changes as unknown as ChangesService,
    annotations as unknown as AnnotationsService,
  );
  const rankingWindows = () => historyWindows(prisma.$queryRaw);
  return { service, prisma, changes, annotations, rankingWindows };
};

describe('RankingsComparisonService', () => {
  it('compares the latest check with the check 30 days before by default', async () => {
    const { service, changes, annotations } = build();

    const result = await service.compare('app_1', {});

    expect(result.to).toMatchObject({
      requested: '2026-11-30',
      day: '2026-11-30',
    });
    expect(result.from).toMatchObject({
      requested: '2026-10-31',
      day: '2026-10-30',
    });
    expect(result.checkDays).toEqual([
      '2026-11-30',
      '2026-11-29',
      '2026-10-30',
      '2026-10-28',
    ]);
    expect(changes.between).toHaveBeenCalledWith(
      'app_1',
      day('2026-10-30'),
      day('2026-11-30'),
      undefined,
    );
    expect(annotations.between).toHaveBeenCalledWith(
      'app_1',
      day('2026-10-30'),
      day('2026-11-30'),
      undefined,
    );
  });

  it('resolves each date to the newest check on or before it', async () => {
    const { service } = build();

    const result = await service.compare('app_1', {
      from: '2026-10-29',
      to: '2026-11-28',
    });

    expect(result.from).toMatchObject({
      requested: '2026-10-29',
      day: '2026-10-28',
    });
    expect(result.to).toMatchObject({
      requested: '2026-11-28',
      day: '2026-10-30',
    });
  });

  it('compares from the oldest check of a younger app', async () => {
    const { service } = build({
      checkDays: ['2026-11-30', '2026-11-27', '2026-11-25'],
    });

    const result = await service.compare('app_1', {});

    expect(result.from).toMatchObject({
      requested: '2026-10-31',
      day: '2026-11-25',
    });
  });

  it('resolves an asked from day to its check before the last year of checks', async () => {
    const { service } = build({ checkDays: ['2026-10-31', '2025-10-30'] });

    const result = await service.compare('app_1', {
      from: '2025-10-31',
      to: '2026-10-31',
    });

    expect(result.from).toMatchObject({
      requested: '2025-10-31',
      day: '2025-10-30',
    });
    expect(result.checkDays).toEqual(['2026-10-31']);
  });

  it('resolves the default from day to its check before the last year of checks', async () => {
    const { service } = build({
      checkDays: ['2026-11-30', '2025-05-20', '2025-04-20'],
    });

    const result = await service.compare('app_1', { to: '2025-06-01' });

    expect(result.to).toMatchObject({
      requested: '2025-06-01',
      day: '2025-05-20',
    });
    expect(result.from).toMatchObject({
      requested: '2025-05-02',
      day: '2025-04-20',
    });
  });

  it('defaults the to day to an asked from day after the latest check', async () => {
    const { service, changes } = build();

    const result = await service.compare('app_1', { from: '2026-12-01' });

    expect(result.to).toMatchObject({
      requested: '2026-12-01',
      day: '2026-11-30',
    });
    expect(result.from).toMatchObject({
      requested: '2026-12-01',
      day: '2026-11-30',
    });
    expect(changes.between).toHaveBeenCalledWith(
      'app_1',
      day('2026-11-30'),
      day('2026-11-30'),
      undefined,
    );
  });

  it('answers no from day for an asked date before every check', async () => {
    const { service, rankingWindows } = build({
      checkDays: ['2026-11-30', '2026-11-25'],
    });

    const result = await service.compare('app_1', { from: '2026-11-01' });

    expect(result.from.day).toBeNull();
    expect(rankingWindows()).toHaveLength(1);
  });

  it('reads one narrow window around each day, never the span between', async () => {
    const { service, rankingWindows } = build();

    await service.compare('app_1', { from: '2026-10-30', to: '2026-11-30' });

    expect(rankingWindows()).toEqual([
      {
        appId: 'app_1',
        from: '2026-10-29',
        to: '2026-10-31',
      },
      {
        appId: 'app_1',
        from: '2026-11-29',
        to: '2026-11-30',
      },
    ]);
  });

  it('reads the check days of the market in one query within a year of the latest check', async () => {
    const { service, prisma } = build();

    await service.compare('app_1', { country: 'de' });

    expect(prisma.keywordRanking.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.keywordRanking.findMany).toHaveBeenCalledWith({
      where: {
        appId: 'app_1',
        keyword: {
          country: 'de',
          tracked: { some: { appId: 'app_1', active: true } },
        },
        date: { gte: day('2025-11-30'), lte: day('2026-11-30') },
      },
      distinct: ['date'],
      orderBy: { date: 'desc' },
      select: { date: true },
    });
  });

  it('answers an empty comparison for an app without checks', async () => {
    const { service, prisma } = build({ checkDays: [] });

    const result = await service.compare('app_1', {});

    expect(result.from.day).toBeNull();
    expect(result.to.day).toBeNull();
    expect(result.checkDays).toEqual([]);
    expect(result.enteredTopTen).toEqual([]);
    expect(prisma.keywordRanking.findMany).not.toHaveBeenCalled();
  });

  it('refuses a span over 365 days', async () => {
    const { service } = build();

    await expect(
      service.compare('app_1', { from: '2025-11-29', to: '2026-11-30' }),
    ).rejects.toThrow(
      new BadRequestException('Range must not exceed 365 days'),
    );
  });

  it('answers 404 for an app it cannot see', async () => {
    const { service } = build({ app: null });

    await expect(service.compare('app_1', {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
