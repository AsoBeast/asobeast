import {
  CHECK_FRESH_DAYS,
  KEYWORD_TOP_APPS,
  SERP_DEPTH,
} from '@asobeast/shared';
import { Prisma, PrismaClient } from '@prisma/client';
import { addDays, toDateKey, utcToday } from '../src/analytics/days';
import {
  aggregateDiscovery,
  type DiscoveryRow,
} from '../src/competitors/discovery';
import { loadDiscoveryRows } from '../src/competitors/discovery-rows';
import { loadSerpDays } from '../src/keywords/keyword-serp-days';
import {
  loadTopAppRows,
  topAppsByKeyword,
} from '../src/keywords/keyword-top-apps';
import type { PrismaService } from '../src/prisma/prisma.service';
import { loadSerpSnapshotDays } from '../src/rankings/serp-snapshot-days';
import { loadTopTens } from '../src/rankings/top-ten';
import { rowsReadFrom, statementsSent } from './helpers/rows-read';
import { testDb } from './helpers/test-db';

const PREFIX = 'serp-reads-';
const OWN_KEYWORDS = 60;
const OTHER_KEYWORDS = 120;
const DAYS = 40;
const STORED_DEPTH = 30;
const WINDOW_DAYS = 30;
const TODAY = utcToday();
const SINCE = addDays(TODAY, -WINDOW_DAYS);
const KNOWN = ['app-1', 'app-2'];
const TITLES = `ARRAY['NULL', '', 'Título, "café" {plan} \\ 日記', 'Habit Tracker']`;

const own = Array.from(
  { length: OWN_KEYWORDS },
  (_, index) => `${PREFIX}own-${index + 1}`,
);
const SPARSE = `${PREFIX}sparse`;
const NEVER_LISTED = `${PREFIX}never`;
const ASKED = [...own, SPARSE, NEVER_LISTED, own[0]];

const isHomeKeyword = (id: string) => id.length % 2 === 0;
const keywordOf = (id: string) => ({
  id,
  text: `phrase ${id}`,
  country: isHomeKeyword(id) ? 'us' : 'gb',
});

describe('Reads of stored search results (e2e)', () => {
  let prisma: PrismaClient;
  const service = () => prisma as unknown as PrismaService;

  const seedKeywords = (prefix: string, count: number) =>
    prisma.$executeRaw`
      INSERT INTO "Keyword" ("id", "text", "store", "country")
      SELECT ${prefix} || k, 'phrase ' || ${prefix} || k, 'APP_STORE', 'us'
      FROM generate_series(1, ${count}::int) k`;

  const seedResults = (prefix: string, count: number) =>
    prisma.$executeRaw`
      INSERT INTO "SerpEntry"
        ("keywordId", "date", "position", "storeAppId", "title", "developer",
         "iconUrl", "ratingAvg", "ratingCount", "createdAt")
      SELECT ${prefix} || k, ${TODAY}::date - d, p,
             'app-' || (k * 7 + p * 11 + d / 9) % 90,
             (${Prisma.raw(TITLES)})[1 + (k + p + d) % 4],
             NULLIF('Developer ' || p % 4, 'Developer 0'),
             CASE (k + d) % 3 WHEN 0 THEN NULL WHEN 1 THEN '' ELSE
               'https://icon.test/' || k || '-' || d END,
             (p % 5)::float, k * p,
             ${TODAY}::date - d + interval '4 hours'
      FROM generate_series(${DAYS - 1}::int, 0, -1) d,
           generate_series(1, ${count}::int) k,
           generate_series(1, ${STORED_DEPTH}::int) p
      WHERE (k + d) % 13 <> 5`;

  const clear = () =>
    prisma.$executeRaw`DELETE FROM "Keyword" WHERE "id" LIKE ${`${PREFIX}%`}`;

  const entries = (since: Date, depth = SERP_DEPTH) =>
    prisma.serpEntry.findMany({
      where: {
        keywordId: { in: ASKED },
        date: { gte: since },
        position: { lte: depth },
      },
      orderBy: [{ date: 'asc' }, { position: 'asc' }],
    });

  beforeAll(async () => {
    prisma = testDb();
    await clear();
    await seedKeywords(`${PREFIX}own-`, OWN_KEYWORDS);
    await seedKeywords(`${PREFIX}other-`, OTHER_KEYWORDS);
    await prisma.keyword.createMany({
      data: [SPARSE, NEVER_LISTED].map((id) => ({
        id,
        text: id,
        store: 'APP_STORE',
        country: 'us',
      })),
    });
    await seedResults(`${PREFIX}own-`, OWN_KEYWORDS);
    await seedResults(`${PREFIX}other-`, OTHER_KEYWORDS);
    await prisma.serpEntry.createMany({
      data: [
        { daysAgo: 0, position: 2, app: 'newest' },
        { daysAgo: 1, position: 1, app: 'listed-twice' },
        { daysAgo: 1, position: 3, app: 'listed-twice' },
      ].map(({ daysAgo, position, app }) => ({
        keywordId: SPARSE,
        date: addDays(TODAY, -daysAgo),
        position,
        storeAppId: app,
        title: `Position ${position}`,
        iconUrl: `https://icon.test/${position}`,
      })),
    });
    await prisma.$executeRawUnsafe('ANALYZE "SerpEntry"');
  }, 60_000);

  afterAll(async () => {
    await clear();
    await prisma.$disconnect();
  });

  describe('read only the rows of the keywords asked for', () => {
    const today = toDateKey(TODAY);
    const cases: [string, () => Promise<unknown>, number, number][] = [
      [
        'the peer comparison',
        () => loadTopTens(service(), ASKED, SINCE, TODAY),
        WINDOW_DAYS,
        SERP_DEPTH,
      ],
      ['the volatility', () => loadSerpDays(prisma, ASKED), 8, SERP_DEPTH],
      [
        'the movers and the action run',
        () => loadSerpSnapshotDays(service(), ASKED, SINCE),
        WINDOW_DAYS,
        SERP_DEPTH,
      ],
      [
        'the competitor discovery',
        () => loadDiscoveryRows(service(), ASKED.map(keywordOf), SINCE, []),
        WINDOW_DAYS,
        SERP_DEPTH,
      ],
      [
        'the top apps',
        () => loadTopAppRows(service(), ASKED, today),
        CHECK_FRESH_DAYS,
        KEYWORD_TOP_APPS,
      ],
    ];

    it.each(cases)('for %s', async (_reader, read, days, depth) => {
      const statements = (await statementsSent(prisma, read)).filter(
        ({ sql }) => sql.includes('position <= '),
      );

      expect(statements).toHaveLength(1);
      await expect(
        rowsReadFrom(prisma, statements[0], 'SerpEntry'),
      ).resolves.toBeLessThanOrEqual(
        (await entries(addDays(TODAY, -days), depth)).length,
      );
    });
  });

  it('answers the lists of the peer comparison as single entries do', async () => {
    const to = addDays(TODAY, -2);
    const expected = new Map<string, Map<string, object>>();
    for (const entry of await entries(SINCE)) {
      if (entry.date > to) continue;
      const days = expected.get(entry.keywordId) ?? new Map<string, object>();
      expected.set(entry.keywordId, days);
      const day = toDateKey(entry.date);
      const { apps = [] } = (days.get(day) ?? {}) as { apps?: string[] };
      days.set(day, {
        apps: [...apps, entry.storeAppId],
        capturedAt: entry.createdAt,
      });
    }

    await expect(loadTopTens(service(), ASKED, SINCE, to)).resolves.toEqual(
      expected,
    );
  });

  it('answers the search days as single entries do', async () => {
    const expected = new Map<string, Map<string, object[]>>();
    for (const { keywordId, date, ...entry } of await entries(SINCE)) {
      const days = expected.get(keywordId) ?? new Map<string, object[]>();
      expected.set(keywordId, days);
      const day = toDateKey(date);
      const { position, storeAppId, title } = entry;
      days.set(day, [
        ...(days.get(day) ?? []),
        { position, storeAppId, title },
      ]);
    }

    await expect(
      loadSerpSnapshotDays(service(), ASKED, SINCE),
    ).resolves.toEqual(
      new Map(
        [...expected].map(([keywordId, days]) => [
          keywordId,
          [...days].map(([date, found]) => ({ date, entries: found })),
        ]),
      ),
    );
  });

  it('answers the newest day of the top apps, however short it is', async () => {
    const today = toDateKey(TODAY);
    const roles = { own: 'app-3', competitors: new Set(['app-4']) };
    const expected = topAppsByKeyword(
      await entries(addDays(TODAY, -CHECK_FRESH_DAYS), KEYWORD_TOP_APPS),
      roles,
    );

    const found = topAppsByKeyword(
      await loadTopAppRows(service(), ASKED, today),
      roles,
    );

    expect(found).toEqual(expected);
    expect(found.get(SPARSE)?.map(({ storeAppId }) => storeAppId)).toEqual([
      'newest',
    ]);
    expect(found.has(NEVER_LISTED)).toBe(false);
  });

  it.each(['us', 'gb'])(
    'discovers the competitors single entries give, home %s',
    async (home) => {
      const single = (await entries(SINCE))
        .filter(({ storeAppId }) => !KNOWN.includes(storeAppId))
        .map((entry): DiscoveryRow => {
          const { text, country } = keywordOf(entry.keywordId);
          return {
            storeAppId: entry.storeAppId,
            title: entry.title,
            developer: entry.developer,
            iconUrl: entry.iconUrl,
            ratingAvg: entry.ratingAvg,
            ratingCount: entry.ratingCount,
            date: entry.date,
            country,
            keywordText: text,
            appearances: 1,
            positionSum: entry.position,
            bestPosition: entry.position,
            newestIcon: entry.iconUrl
              ? { url: entry.iconUrl, date: entry.date }
              : null,
          };
        });
      const grouped = await loadDiscoveryRows(
        service(),
        ASKED.map(keywordOf),
        SINCE,
        KNOWN,
      );
      const facts = (rows: DiscoveryRow[]) =>
        aggregateDiscovery(rows, home).map(
          ({ storeAppId, appearances, keywordCount, ...item }) => ({
            storeAppId,
            appearances,
            keywordCount,
            bestPosition: item.bestPosition,
            avgPosition: item.avgPosition,
          }),
        );

      expect(facts(grouped)).toEqual(facts(single));
      expect(facts(grouped)).toHaveLength(20);
      expect(grouped.length).toBeLessThan(single.length / 2);
      expect(grouped.some((row) => KNOWN.includes(row.storeAppId))).toBe(false);
    },
  );

  it('keeps the newest listing and the newest icon of each keyword and app', async () => {
    const newest = new Map<string, { title: string; date: Date }>();
    const icons = new Map<string, { url: string; date: Date }>();
    for (const entry of (await entries(SINCE)).reverse()) {
      const key = `phrase ${entry.keywordId}~${entry.storeAppId}`;
      const { title, date, iconUrl } = entry;
      const known = newest.get(key);
      if (!known || date.getTime() === known.date.getTime()) {
        newest.set(key, { title, date });
      }
      const icon = icons.get(key);
      if (iconUrl && (!icon || date.getTime() === icon.date.getTime())) {
        icons.set(key, { url: iconUrl, date });
      }
    }

    const grouped = await loadDiscoveryRows(
      service(),
      ASKED.map(keywordOf),
      SINCE,
      [],
    );

    expect(grouped).toHaveLength(newest.size);
    for (const row of grouped) {
      const key = `${row.keywordText}~${row.storeAppId}`;
      expect({ title: row.title, date: row.date }).toEqual(newest.get(key));
      expect(row.newestIcon).toEqual(icons.get(key) ?? null);
    }
  });

  it('takes the higher place of an app listed twice in one day', async () => {
    const twice = (
      await loadDiscoveryRows(service(), [keywordOf(SPARSE)], SINCE, [])
    ).find(({ storeAppId }) => storeAppId === 'listed-twice');

    expect(twice).toMatchObject({
      title: 'Position 1',
      newestIcon: { url: 'https://icon.test/1' },
      appearances: 2,
      positionSum: 4,
      bestPosition: 1,
    });
  });

  it('sends nothing without a keyword', async () => {
    const sent = await statementsSent(prisma, async () => {
      await loadTopTens(service(), [], SINCE, TODAY);
      await loadSerpSnapshotDays(service(), [], SINCE);
      await loadDiscoveryRows(service(), [], SINCE, []);
      await loadTopAppRows(service(), [], toDateKey(TODAY));
    });

    expect(sent).toEqual([]);
  });
});
