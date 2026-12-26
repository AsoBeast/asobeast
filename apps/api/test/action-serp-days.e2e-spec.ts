import { PrismaClient } from '@prisma/client';
import { loadSerpSnapshotDays } from '../src/rankings/serp-snapshot-days';
import { loadSerpDays } from '../src/keywords/keyword-serp-days';
import { serpVolatilities } from '../src/keywords/keyword-volatility';
import type { PrismaService } from '../src/prisma/prisma.service';
import { TOP_TEN_ROWS } from '../src/rankings/top-ten';
import { serpVolatility } from '../src/rankings/serp-volatility';
import { testDb } from './helpers/test-db';

const PREFIX = 'action-serp-';
const FROM = new Date('2026-11-22T15:40:00.000Z');
const NEWEST_LEADER_WINDOW = new Date('2026-11-22T00:00:00.000Z');

const SEARCHES: Record<string, Record<string, number[]>> = {
  full: {
    '2026-11-21': [1, 2, 3],
    '2026-11-22': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    '2026-11-29': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    '2026-11-30': [10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  },
  gaps: { '2026-11-24': [2, 5, 9], '2026-11-28': [1, 11] },
  deep: { '2026-11-29': [11, 12, 40] },
  leaderless: { '2026-12-01': [2, 3] },
  old: { '2026-10-01': [1, 2] },
  none: {},
};

const TITLES = ['NULL', '', 'Título, "café" {plan} \\ 日記', 'Habit Tracker'];

const keywordIds = Object.keys(SEARCHES).map((name) => `${PREFIX}${name}`);

describe('Search days of the action run (e2e)', () => {
  let prisma: PrismaClient;

  const service = () => prisma as unknown as PrismaService;

  const entriesSince = (from: Date) =>
    prisma.serpEntry.findMany({
      where: {
        keywordId: { in: keywordIds },
        date: { gte: from },
        ...TOP_TEN_ROWS,
      },
      orderBy: [{ date: 'asc' }, { position: 'asc' }],
      select: {
        keywordId: true,
        date: true,
        position: true,
        storeAppId: true,
        title: true,
      },
    });

  type Entry = Awaited<ReturnType<typeof entriesSince>>[number];

  function daysOf<Item>(
    entries: Entry[],
    item: (entry: Entry) => Item,
  ): Map<string, Map<string, Item[]>> {
    const byKeyword = new Map<string, Map<string, Item[]>>();
    for (const entry of entries) {
      const days = byKeyword.get(entry.keywordId) ?? new Map<string, Item[]>();
      byKeyword.set(entry.keywordId, days);
      const day = entry.date.toISOString().slice(0, 10);
      days.set(day, [...(days.get(day) ?? []), item(entry)]);
    }
    return byKeyword;
  }

  beforeAll(async () => {
    prisma = testDb();
    await prisma.keyword.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.keyword.createMany({
      data: keywordIds.map((id) => ({
        id,
        text: id,
        store: 'APP_STORE',
        country: 'us',
      })),
    });
    await prisma.serpEntry.createMany({
      data: Object.entries(SEARCHES).flatMap(([name, days]) =>
        Object.entries(days).flatMap(([day, positions]) =>
          positions.map((position, index) => ({
            keywordId: `${PREFIX}${name}`,
            date: new Date(day),
            position,
            storeAppId: `app-${name}-${index % 7}`,
            title: TITLES[index % TITLES.length],
          })),
        ),
      ),
    });
  });

  afterAll(async () => {
    await prisma.keyword.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.$disconnect();
  });

  it('answers each search day as reading its entries one by one does', async () => {
    const byEntry = daysOf(
      await entriesSince(FROM),
      ({ position, storeAppId, title }) => ({ position, storeAppId, title }),
    );

    const days = await loadSerpSnapshotDays(service(), keywordIds, FROM);

    expect(days).toEqual(
      new Map(
        [...byEntry].map(([keywordId, dates]) => [
          keywordId,
          [...dates].map(([date, entries]) => ({ date, entries })),
        ]),
      ),
    );
    expect([...days.keys()].sort()).toEqual([
      `${PREFIX}full`,
      `${PREFIX}gaps`,
      `${PREFIX}leaderless`,
    ]);
    expect(days.get(`${PREFIX}full`)?.map((day) => day.date)).toEqual([
      '2026-11-22',
      '2026-11-29',
      '2026-11-30',
    ]);
  });

  it('answers the top ten apps and the volatility the single entries gave', async () => {
    const byEntry = daysOf(
      await entriesSince(NEWEST_LEADER_WINDOW),
      (entry) => entry.storeAppId,
    );

    expect(await loadSerpDays(prisma, keywordIds)).toEqual(byEntry);
    expect(await serpVolatilities(service(), keywordIds)).toEqual(
      new Map(
        [...byEntry].map(([keywordId, days]) => [
          keywordId,
          serpVolatility([...days.values()]),
        ]),
      ),
    );
  });
});
