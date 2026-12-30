import { NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import { TrackedKeywordAccess } from '../keywords/tracked-keyword.access';
import { PrismaService } from '../prisma/prisma.service';
import { SerpService } from './serp.service';

interface StoredRow {
  position: number;
  storeAppId: string;
  title: string;
  developer?: string | null;
  iconUrl?: string | null;
  ratingAvg?: number | null;
  ratingCount?: number | null;
}

interface SerpWhere {
  keywordId: string;
  position?: number;
  date?: Date | { lt: Date };
}

const isDay = (date: SerpWhere['date']): date is Date => date instanceof Date;

const LATEST = '2026-07-01';

const row = (position: number, storeAppId: string, title = storeAppId) => ({
  position,
  storeAppId,
  title,
  developer: null,
  iconUrl: null,
  ratingAvg: null,
  ratingCount: null,
});

const play = {
  id: 'kw1',
  text: 'habit tracker',
  store: Store.GOOGLE_PLAY,
  country: 'us',
};

const dayKey = (date: Date) => date.toISOString().slice(0, 10);

describe('SerpService.serp', () => {
  const setup = (options?: {
    keyword?: unknown;
    days?: Record<string, StoredRow[]>;
    apps?: unknown[];
    snapshots?: {
      appId: string;
      subtitle: string | null;
      summary?: string | null;
    }[];
    kept?: { storeAppId: string; text: string; day: Date }[];
  }) => {
    const keyword =
      options && 'keyword' in options
        ? options.keyword
        : {
            id: 'kw1',
            text: 'habit tracker',
            store: Store.APP_STORE,
            country: 'us',
          };
    const requireKeyword = jest.fn((keywordId: string) =>
      keyword
        ? Promise.resolve(keyword)
        : Promise.reject(
            new NotFoundException(`Keyword ${keywordId} not found`),
          ),
    );
    const trackedKeywords = {
      require: requireKeyword,
    } as unknown as TrackedKeywordAccess;
    const days = options?.days ?? { [LATEST]: [] };
    const captured = Object.keys(days)
      .filter((day) => days[day].length > 0)
      .sort()
      .reverse()
      .map((day) => ({ date: new Date(`${day}T00:00:00.000Z`) }));
    const findMany = jest
      .fn<Promise<unknown[]>, [{ where: SerpWhere; take?: number }]>()
      .mockImplementation(({ where, take }) => {
        if (where.position === 1) {
          return Promise.resolve(captured.slice(0, take));
        }
        return Promise.resolve(
          isDay(where.date) ? (days[dayKey(where.date)] ?? []) : [],
        );
      });
    const findFirst = jest
      .fn<Promise<unknown>, [{ where: SerpWhere }]>()
      .mockImplementation(({ where }) => {
        const before = where.date && !isDay(where.date) ? where.date.lt : null;
        return Promise.resolve(
          captured.find((day) => before !== null && day.date < before) ?? null,
        );
      });
    const appFindMany = jest.fn().mockResolvedValue(options?.apps ?? []);
    const snapshotFindMany = jest
      .fn()
      .mockResolvedValue(options?.snapshots ?? []);
    const keptFindMany = jest.fn().mockResolvedValue(options?.kept ?? []);
    const prisma = {
      serpEntry: { findMany, findFirst },
      app: { findMany: appFindMany },
      appSnapshot: { findMany: snapshotFindMany },
      playShortDescription: { findMany: keptFindMany },
    };
    const service = new SerpService(
      prisma as unknown as PrismaService,
      trackedKeywords,
    );
    const daysRead = () =>
      findMany.mock.calls
        .map(([query]) => query.where)
        .filter((where) => isDay(where.date))
        .map((where) => dayKey(where.date as Date));
    return {
      service,
      findMany,
      appFindMany,
      snapshotFindMany,
      keptFindMany,
      requireKeyword,
      daysRead,
    };
  };

  it('throws when the caller does not track the keyword', async () => {
    const { service } = setup({ keyword: null });
    await expect(service.serp('missing', {})).rejects.toThrow(
      'Keyword missing not found',
    );
  });

  it('authorizes the keyword before reading any serp entry', async () => {
    const { service, findMany, requireKeyword } = setup();
    await service.serp('kw1', {});
    expect(requireKeyword).toHaveBeenCalledWith('kw1');
    expect(requireKeyword.mock.invocationCallOrder[0]).toBeLessThan(
      findMany.mock.invocationCallOrder[0],
    );
  });

  it('returns an empty snapshot with null date when never checked', async () => {
    const { service, findMany } = setup({ days: {} });
    const snapshot = await service.serp('kw1', {});
    expect(snapshot).toEqual({
      keywordId: 'kw1',
      text: 'habit tracker',
      date: null,
      entries: [],
      comparedTo: null,
      exits: [],
      dates: [],
    });
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('reads the captured days newest first from the first position of each day', async () => {
    const { service, findMany } = setup({
      days: {
        '2026-06-29': [row(1, 'a')],
        [LATEST]: [row(1, 'a')],
        '2026-06-30': [row(1, 'a')],
      },
    });

    const snapshot = await service.serp('kw1', {});

    expect(findMany).toHaveBeenCalledWith({
      where: { keywordId: 'kw1', position: 1 },
      orderBy: { date: 'desc' },
      take: 365,
      select: { date: true },
    });
    expect(snapshot.dates).toEqual([LATEST, '2026-06-30', '2026-06-29']);
  });

  it('shows the newest day against the day before it', async () => {
    const { service, daysRead } = setup({
      days: {
        '2026-06-30': [row(1, 'b'), row(2, 'a'), row(3, 'gone')],
        [LATEST]: [row(1, 'a'), row(2, 'b'), row(3, 'new')],
      },
    });

    const snapshot = await service.serp('kw1', {});

    expect(snapshot.date).toBe(LATEST);
    expect(snapshot.comparedTo).toBe('2026-06-30');
    expect(daysRead().sort()).toEqual(['2026-06-30', LATEST]);
    expect(
      snapshot.entries.map(({ storeAppId, previous, delta, movement }) => ({
        storeAppId,
        previous,
        delta,
        movement,
      })),
    ).toEqual([
      { storeAppId: 'a', previous: 2, delta: -1, movement: 'up' },
      { storeAppId: 'b', previous: 1, delta: 1, movement: 'down' },
      { storeAppId: 'new', previous: null, delta: null, movement: 'new' },
    ]);
    expect(snapshot.exits).toEqual([
      {
        previous: 3,
        storeAppId: 'gone',
        title: 'gone',
        developer: null,
        iconUrl: null,
        appId: null,
        isCompetitor: false,
      },
    ]);
  });

  it('compares an asked day with the captured day before it', async () => {
    const { service } = setup({
      days: {
        [LATEST]: [row(1, 'a')],
        '2026-06-30': [row(1, 'a')],
        '2026-06-20': [row(1, 'a')],
        '2026-06-10': [row(1, 'a')],
      },
    });

    const snapshot = await service.serp('kw1', { date: '2026-06-20' });

    expect(snapshot.date).toBe('2026-06-20');
    expect(snapshot.comparedTo).toBe('2026-06-10');
  });

  it('compares a day older than the captured day list with the day before it', async () => {
    const days: Record<string, StoredRow[]> = {};
    for (let back = 0; back < 400; back += 1) {
      const day = new Date(Date.UTC(2026, 6, 1) - back * 86_400_000);
      days[dayKey(day)] = [row(1, 'a')];
    }
    const { service } = setup({ days });

    const snapshot = await service.serp('kw1', { date: '2025-06-01' });

    expect(snapshot.dates).toHaveLength(365);
    expect(snapshot.dates).not.toContain('2025-06-01');
    expect(snapshot.comparedTo).toBe('2025-05-31');
    expect(snapshot.entries[0]).toMatchObject({ movement: 'same' });
  });

  it('answers an empty day for an asked day that was not captured', async () => {
    const { service, daysRead } = setup({
      days: {
        [LATEST]: [row(1, 'a')],
        '2026-06-20': [row(1, 'a')],
      },
    });

    const snapshot = await service.serp('kw1', { date: '2026-06-25' });

    expect(snapshot).toMatchObject({
      date: '2026-06-25',
      entries: [],
      exits: [],
      comparedTo: null,
      dates: [LATEST, '2026-06-20'],
    });
    expect(daysRead()).toEqual(['2026-06-25']);
  });

  it('answers no movement on the first captured day', async () => {
    const { service } = setup({ days: { [LATEST]: [row(1, 'a')] } });

    const snapshot = await service.serp('kw1', {});

    expect(snapshot.comparedTo).toBeNull();
    expect(snapshot.exits).toEqual([]);
    expect(snapshot.entries[0]).toMatchObject({
      previous: null,
      delta: null,
      movement: 'none',
    });
  });

  it('annotates self, competitor and unknown apps', async () => {
    const { service } = setup({
      days: {
        [LATEST]: [
          {
            position: 1,
            storeAppId: 'self-store',
            title: 'You',
            developer: 'Me',
            ratingAvg: 4.5,
            ratingCount: 100,
          },
          {
            position: 2,
            storeAppId: 'rival-store',
            title: 'Rival',
            developer: 'Them',
            ratingAvg: 4,
            ratingCount: 50,
          },
          {
            position: 3,
            storeAppId: 'unknown-store',
            title: 'Stranger',
            developer: null,
            ratingAvg: null,
            ratingCount: null,
          },
        ],
      },
      apps: [
        { id: 'app1', storeAppId: 'self-store', isCompetitor: false },
        { id: 'app2', storeAppId: 'rival-store', isCompetitor: true },
      ],
    });

    const snapshot = await service.serp('kw1', {});

    expect(snapshot.date).toBe(LATEST);
    expect(snapshot.entries[0]).toMatchObject({
      appId: 'app1',
      isCompetitor: false,
    });
    expect(snapshot.entries[1]).toMatchObject({
      appId: 'app2',
      isCompetitor: true,
    });
    expect(snapshot.entries[2]).toMatchObject({
      appId: null,
      isCompetitor: false,
    });
  });

  it('annotates entries and exits through one lookup of every store app', async () => {
    const { service, appFindMany } = setup({
      days: {
        '2026-06-30': [row(1, 'rival-store'), row(2, 'self-store')],
        [LATEST]: [row(1, 'self-store'), row(2, 'other')],
      },
      apps: [
        { id: 'app1', storeAppId: 'self-store', isCompetitor: false },
        { id: 'app2', storeAppId: 'rival-store', isCompetitor: true },
      ],
    });

    const snapshot = await service.serp('kw1', {});

    expect(appFindMany).toHaveBeenCalledTimes(1);
    const [query] = appFindMany.mock.calls[0] as [
      { where: { storeAppId: { in: string[] } } },
    ];
    expect([...query.where.storeAppId.in].sort()).toEqual([
      'other',
      'rival-store',
      'self-store',
    ]);
    expect(snapshot.exits).toEqual([
      expect.objectContaining({
        storeAppId: 'rival-store',
        appId: 'app2',
        isCompetitor: true,
      }),
    ]);
  });

  it('answers the icon and how the title holds the keyword', async () => {
    const icon = 'https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg';
    const { service, findMany } = setup({
      days: {
        [LATEST]: [
          { ...row(1, 'a', 'Habit Tracker Pro'), iconUrl: icon },
          row(2, 'b', 'Streaks'),
        ],
      },
    });

    const snapshot = await service.serp('kw1', {});

    expect(snapshot.entries[0]).toMatchObject({
      iconUrl: icon,
      titleMatch: 'phrase',
      titleSegments: [
        { text: 'Habit', match: 'exact' },
        { text: ' ', match: 'none' },
        { text: 'Tracker', match: 'exact' },
        { text: ' Pro', match: 'none' },
      ],
    });
    expect(snapshot.entries[1]).toMatchObject({
      iconUrl: null,
      titleMatch: 'none',
      titleSegments: [{ text: 'Streaks', match: 'none' }],
    });
    const shownDay = findMany.mock.calls.find(
      ([query]) => query.where.date !== undefined,
    ) as unknown as [{ select: Record<string, boolean> }];
    expect(shownDay[0].select.iconUrl).toBe(true);
  });

  it('puts the subtitle and placement on a followed app', async () => {
    const { service, snapshotFindMany } = setup({
      days: {
        [LATEST]: [
          row(1, 'self-store', 'Streaks'),
          row(2, 'rival-store', 'Habit Builder'),
        ],
      },
      apps: [
        {
          id: 'app1',
          storeAppId: 'self-store',
          country: 'us',
          isCompetitor: false,
        },
        {
          id: 'app2',
          storeAppId: 'rival-store',
          country: 'us',
          isCompetitor: true,
        },
      ],
      snapshots: [
        { appId: 'app1', subtitle: 'Habit tracker and planner' },
        { appId: 'app2', subtitle: 'Tracker for streaks' },
      ],
    });

    const snapshot = await service.serp('kw1', {});

    expect(snapshotFindMany).toHaveBeenCalledTimes(1);
    expect(snapshot.entries[0]).toMatchObject({
      subtitle: 'Habit tracker and planner',
      placement: 'subtitle',
      subtitleSegments: [
        { text: 'Habit', match: 'exact' },
        { text: ' ', match: 'none' },
        { text: 'tracker', match: 'exact' },
        { text: ' and planner', match: 'none' },
      ],
    });
    expect(snapshot.entries[1]).toMatchObject({
      subtitle: 'Tracker for streaks',
      placement: 'split',
    });
  });

  it('judges an unfollowed app on its title alone', async () => {
    const { service } = setup({
      days: {
        [LATEST]: [row(1, 'a', 'Habit Tracker'), row(2, 'b', 'Streaks Pro')],
      },
    });

    const snapshot = await service.serp('kw1', {});

    expect(snapshot.entries[0].placement).toBe('title');
    expect(snapshot.entries[0]).not.toHaveProperty('subtitle');
    expect(snapshot.entries[0]).not.toHaveProperty('subtitleSegments');
    expect(snapshot.entries[1]).not.toHaveProperty('placement');
    expect(snapshot.entries[1]).not.toHaveProperty('subtitle');
  });

  it('judges a google play competitor on its captured short description, not the search text', async () => {
    const { service } = setup({
      keyword: play,
      days: {
        [LATEST]: [
          row(1, 'own', 'Habit Tracker'),
          row(2, 'rival', 'Daily Goals'),
          row(3, 'stranger', 'Streaks'),
        ],
      },
      apps: [
        { id: 'app1', storeAppId: 'own', country: 'us', isCompetitor: false },
        { id: 'app2', storeAppId: 'rival', country: 'us', isCompetitor: true },
      ],
      snapshots: [
        { appId: 'app1', subtitle: null, summary: 'Build habits that stick' },
        { appId: 'app2', subtitle: null, summary: 'Plan your day' },
      ],
    });

    const { entries } = await service.serp('kw1', {});

    expect(entries[0]).toMatchObject({
      shortDescription: 'Build habits that stick',
      placement: 'title',
    });
    expect(entries[1]).toMatchObject({
      shortDescription: 'Plan your day',
      placement: 'none',
    });
    expect(entries[2]).not.toHaveProperty('shortDescription');
    expect(entries[2]).not.toHaveProperty('placement');
  });

  it('judges a google play app on the title and the captured short description', async () => {
    const { service } = setup({
      keyword: play,
      days: {
        [LATEST]: [
          row(1, 'both', 'Habit Tracker'),
          row(2, 'desc', 'Streaks'),
          row(3, 'split', 'Habit Builder'),
        ],
      },
      apps: [
        { id: 'app1', storeAppId: 'both', country: 'us', isCompetitor: true },
        { id: 'app2', storeAppId: 'desc', country: 'us', isCompetitor: false },
        { id: 'app3', storeAppId: 'split', country: 'us', isCompetitor: true },
      ],
      snapshots: [
        {
          appId: 'app1',
          subtitle: null,
          summary: 'Habit tracker for streaks',
        },
        {
          appId: 'app2',
          subtitle: 'Ignored subtitle',
          summary: 'Habit tracker and planner',
        },
        { appId: 'app3', subtitle: null, summary: 'Tracker for streaks' },
      ],
    });

    const { entries } = await service.serp('kw1', {});

    expect(entries[0]).toMatchObject({
      shortDescription: 'Habit tracker for streaks',
      placement: 'both',
    });
    expect(entries[1]).toMatchObject({
      shortDescription: 'Habit tracker and planner',
      placement: 'subtitle',
      shortDescriptionSegments: [
        { text: 'Habit', match: 'exact' },
        { text: ' ', match: 'none' },
        { text: 'tracker', match: 'exact' },
        { text: ' and planner', match: 'none' },
      ],
    });
    expect(entries[2].placement).toBe('split');
    expect(
      entries.some(
        (entry) => 'subtitle' in entry || 'subtitleSegments' in entry,
      ),
    ).toBe(false);
  });

  it('reads an empty captured short description as unknown', async () => {
    const { service } = setup({
      keyword: play,
      days: { [LATEST]: [row(1, 'rival', 'Daily Goals')] },
      apps: [
        { id: 'app2', storeAppId: 'rival', country: 'us', isCompetitor: true },
      ],
      snapshots: [{ appId: 'app2', subtitle: null, summary: '' }],
    });

    const { entries } = await service.serp('kw1', {});

    expect(entries[0]).not.toHaveProperty('shortDescription');
    expect(entries[0]).not.toHaveProperty('shortDescriptionSegments');
    expect(entries[0]).not.toHaveProperty('placement');
  });

  it('reads the newest google play listing of the keyword market by the end of the shown day', async () => {
    const { service, snapshotFindMany } = setup({
      keyword: play,
      days: { [LATEST]: [row(1, 'rival', 'Daily Goals')] },
      apps: [
        { id: 'app2', storeAppId: 'rival', country: 'gb', isCompetitor: true },
      ],
    });

    await service.serp('kw1', {});

    expect(snapshotFindMany).toHaveBeenCalledTimes(1);
    expect(snapshotFindMany).toHaveBeenCalledWith({
      where: {
        OR: [
          {
            appId: 'app2',
            country: 'us',
            localization: null,
            capturedAt: { lt: new Date('2026-07-02T00:00:00.000Z') },
          },
        ],
      },
      orderBy: { capturedAt: 'desc' },
      distinct: ['appId'],
      select: {
        appId: true,
        subtitle: true,
        subtitleUnread: true,
        summary: true,
      },
    });
  });

  it('reads a day without short descriptions as unknown, never as neither', async () => {
    const { service } = setup({
      keyword: play,
      days: {
        [LATEST]: [
          row(1, 'a', 'Habit Tracker'),
          row(2, 'b', 'Streaks'),
          row(3, 'c', 'Daily Goals'),
        ],
      },
    });

    const { entries } = await service.serp('kw1', {});

    expect(entries.some((entry) => entry.placement === 'none')).toBe(false);
    expect(entries[0].placement).toBe('title');
    expect(entries[1]).not.toHaveProperty('placement');
  });

  it('judges apps without a captured listing on the short description a score kept', async () => {
    const day = new Date('2026-06-28T00:00:00.000Z');
    const { service, keptFindMany } = setup({
      keyword: play,
      days: {
        [LATEST]: [
          row(1, 'own', 'Daily Streaks'),
          row(2, 'rival', 'Daily Goals'),
          row(3, 'stranger', 'Streaks'),
        ],
      },
      apps: [
        { id: 'app1', storeAppId: 'own', country: 'us', isCompetitor: false },
        { id: 'app2', storeAppId: 'rival', country: 'us', isCompetitor: true },
      ],
      snapshots: [
        { appId: 'app1', subtitle: null, summary: 'Build habits that stick' },
      ],
      kept: [
        { storeAppId: 'own', text: 'An older text', day },
        { storeAppId: 'rival', text: 'Plan your day', day },
        { storeAppId: 'stranger', text: 'Habit tracker for streaks', day },
      ],
    });

    const { entries } = await service.serp('kw1', {});

    expect(keptFindMany).toHaveBeenCalledTimes(1);
    expect(entries[0].shortDescription).toBe('Build habits that stick');
    expect(entries[0]).not.toHaveProperty('shortDescriptionSeenOn');
    expect(entries[1]).toMatchObject({
      shortDescription: 'Plan your day',
      shortDescriptionSeenOn: '2026-06-28',
      placement: 'none',
    });
    expect(entries[2]).toMatchObject({
      shortDescription: 'Habit tracker for streaks',
      shortDescriptionSeenOn: '2026-06-28',
      placement: 'subtitle',
    });
  });

  it('keeps an empty captured short description unknown over a kept one', async () => {
    const { service } = setup({
      keyword: play,
      days: { [LATEST]: [row(1, 'rival', 'Daily Goals')] },
      apps: [
        { id: 'app2', storeAppId: 'rival', country: 'us', isCompetitor: true },
      ],
      snapshots: [{ appId: 'app2', subtitle: null, summary: '' }],
      kept: [
        {
          storeAppId: 'rival',
          text: 'Plan your day',
          day: new Date('2026-06-28T00:00:00.000Z'),
        },
      ],
    });

    const { entries } = await service.serp('kw1', {});

    expect(entries[0]).not.toHaveProperty('shortDescription');
    expect(entries[0]).not.toHaveProperty('shortDescriptionSeenOn');
    expect(entries[0]).not.toHaveProperty('placement');
  });

  it('never reads kept short descriptions on the app store', async () => {
    const { service, keptFindMany } = setup({
      days: { [LATEST]: [row(1, 'a', 'Habit Tracker')] },
    });

    await service.serp('kw1', {});

    expect(keptFindMany).not.toHaveBeenCalled();
  });

  it('never answers a short description for an app store keyword', async () => {
    const { service } = setup({
      days: { [LATEST]: [row(1, 'a', 'Habit Tracker')] },
    });

    const { entries } = await service.serp('kw1', {});

    expect(entries[0]).not.toHaveProperty('shortDescription');
    expect(entries[0]).not.toHaveProperty('shortDescriptionSegments');
  });
});
