import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store, StoreIndexDay } from '@prisma/client';
import { addDays, DAY_MS, toDateKey, utcToday } from '../src/analytics/days';
import { AppModule } from '../src/app.module';
import { JOBS, QUEUES } from '../src/jobs/jobs.types';
import {
  StoreIndexRun,
  StoreIndexService,
} from '../src/store-index/store-index.service';
import {
  createPipelineHarness,
  type PipelineHarness,
} from './helpers/pipeline-harness';
import { testDb } from './helpers/test-db';
import { closeWorkers, obliterateQueues } from './obliterate-queues';

const NOW = new Date('2026-12-10T00:30:00.000Z');
const LAST_DAY = new Date('2026-12-09T00:00:00.000Z');
const OCTOBER = '2026-10-01T00:00:00.000Z';
const LETTERS = 'abcdefghij'.split('');

type ListOn = (keyword: number, day: Date) => string[] | null;

interface Market {
  store: Store;
  country: string;
}

const PLAY_US: Market = { store: 'GOOGLE_PLAY', country: 'us' };
const APP_STORE_US: Market = { store: 'APP_STORE', country: 'us' };
const PLAY_DE: Market = { store: 'GOOGLE_PLAY', country: 'de' };

const dayOf = (key: string): Date => new Date(`${key}T00:00:00.000Z`);

const idOf = (keyword: number): string =>
  `k${String(keyword).padStart(2, '0')}`;

const ownApps = (keyword: number): string[] =>
  LETTERS.map((letter) => `${idOf(keyword)}-${letter}`);

const alternate = (list: readonly string[], day: Date): string[] =>
  (day.getTime() / DAY_MS) % 2 === 0
    ? [...list]
    : [...list.slice(0, 8), list[9], list[8], ...list.slice(10)];

const calm: ListOn = (keyword, day) => alternate(ownApps(keyword), day);

const withOwnAtThree = (keyword: number, day: Date): string[] => {
  const list = calm(keyword, day) ?? [];
  return [...list.slice(0, 2), 'own', ...list.slice(3)];
};

const daysBetween = (first: Date, last: Date): Date[] =>
  Array.from(
    { length: (last.getTime() - first.getTime()) / DAY_MS + 1 },
    (_, index) => addDays(first, index),
  );

const fortyDays = daysBetween(addDays(LAST_DAY, -39), LAST_DAY);

const isOn = (day: Date, key: string): boolean => toDateKey(day) === key;

describe('store index (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let service: StoreIndexService;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    await closeWorkers(app);
    prisma = testDb();
    service = app.get(StoreIndexService);
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE "StoreIndexDay", "SearchSourceEpoch", "Keyword" CASCADE`;
  });

  afterAll(async () => {
    await prisma.$executeRaw`TRUNCATE "StoreIndexDay", "SearchSourceEpoch", "Keyword" CASCADE`;
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const seedEpoch = (store: Store, source: string, firstSeenAt: string) =>
    prisma.searchSourceEpoch.create({
      data: { store, source, firstSeenAt: new Date(firstSeenAt) },
    });

  const seedOctoberEpochs = async (): Promise<void> => {
    await seedEpoch('GOOGLE_PLAY', 'google_play:1:direct', OCTOBER);
    await seedEpoch('APP_STORE', 'app_store:1:direct', OCTOBER);
  };

  const seedDays = async (
    market: Market,
    days: readonly Date[],
    listOn: ListOn,
    count = 30,
  ): Promise<string[]> => {
    const ids: string[] = [];
    for (let keyword = 0; keyword < count; keyword += 1) {
      const { id } = await prisma.keyword.create({
        data: { text: `phrase ${idOf(keyword)}`, ...market },
      });
      ids.push(id);
      await prisma.serpEntry.createMany({
        data: days.flatMap((day) =>
          (listOn(keyword, day) ?? []).map((storeAppId, index) => ({
            keywordId: id,
            date: day,
            position: index + 1,
            storeAppId,
            title: storeAppId,
            createdAt: new Date(day.getTime() + 3 * 3_600_000),
          })),
        ),
      });
    }
    return ids;
  };

  const rowsOf = (market: Market = PLAY_US): Promise<StoreIndexDay[]> =>
    prisma.storeIndexDay.findMany({
      where: market,
      orderBy: { day: 'asc' },
    });

  const rowOn = async (
    key: string,
    market: Market = PLAY_US,
  ): Promise<StoreIndexDay | undefined> =>
    (await rowsOf(market)).find((row) => toDateKey(row.day) === key);

  const run = (now: Date = NOW): Promise<StoreIndexRun> =>
    service.recordClosedDays(now);

  it('scores a calm week as zero', async () => {
    await seedOctoberEpochs();
    await seedDays(PLAY_US, fortyDays, calm);

    await expect(run()).resolves.toEqual({ days: 7, rows: 7, scored: 7 });

    const rows = await rowsOf();
    expect(rows.map((row) => toDateKey(row.day))).toEqual(
      daysBetween(dayOf('2026-12-03'), LAST_DAY).map(toDateKey),
    );
    for (const row of rows) {
      expect(row).toMatchObject({
        value: 0,
        skipped: null,
        baselined: 30,
        inherited: 0,
        meanDistance: 0.48,
        expected: 30,
        checked: 30,
        method: 'rbo90-top10-v1',
        source: 'google_play:1:direct',
      });
    }
  });

  it('counts a broad wave', async () => {
    await seedOctoberEpochs();
    await seedDays(PLAY_US, fortyDays, (keyword, day) =>
      keyword < 15 && isOn(day, '2026-12-09')
        ? [`${idOf(keyword)}-z`, ...(calm(keyword, day) ?? []).slice(0, 9)]
        : calm(keyword, day),
    );

    await run();

    expect(await rowOn('2026-12-09')).toMatchObject({
      value: 50,
      leadingAppShare: 6.67,
      valueWithoutLeadingApp: 50,
    });
  });

  it('reads one app falling as concentrated', async () => {
    await seedOctoberEpochs();
    await seedDays(PLAY_US, fortyDays, (keyword, day) =>
      keyword < 15 && isOn(day, '2026-12-09')
        ? [
            ...withOwnAtThree(keyword, day).filter((app) => app !== 'own'),
            `${idOf(keyword)}-n`,
          ]
        : withOwnAtThree(keyword, day),
    );

    await run();

    expect(await rowOn('2026-12-09')).toMatchObject({
      value: 50,
      leadingAppShare: 100,
      valueWithoutLeadingApp: 0,
    });
  });

  it('skips a partial day and scores the next one', async () => {
    await seedOctoberEpochs();
    await seedDays(PLAY_US, fortyDays, (keyword, day) =>
      keyword >= 26 && isOn(day, '2026-12-08') ? null : calm(keyword, day),
    );

    await run();

    expect(await rowOn('2026-12-08')).toMatchObject({
      skipped: 'partial',
      value: null,
      expected: 30,
      checked: 26,
      meanDistance: 0.48,
    });
    expect(await rowOn('2026-12-09')).toMatchObject({
      skipped: null,
      value: 0,
      expected: 26,
      checked: 26,
    });
  });

  it('records how far a calm source change moved the results', async () => {
    await seedOctoberEpochs();
    await seedEpoch(
      'GOOGLE_PLAY',
      'google_play:2:direct',
      '2026-12-07T10:00:00.000Z',
    );
    await seedDays(PLAY_US, fortyDays, calm);

    await run();

    for (const key of ['2026-12-07', '2026-12-08']) {
      expect(await rowOn(key)).toMatchObject({
        skipped: 'source-change',
        source: 'google_play:2:direct',
        sourceShift: 0,
        value: null,
      });
    }
    expect(await rowOn('2026-12-09')).toMatchObject({
      skipped: null,
      value: 0,
      baselined: 30,
      inherited: 30,
      source: 'google_play:2:direct',
    });
    expect(await rowOn('2026-12-06')).toMatchObject({
      skipped: null,
      source: 'google_play:1:direct',
      inherited: 0,
    });
  });

  it('counts a reordering source change once, on its own day', async () => {
    await seedOctoberEpochs();
    await seedEpoch(
      'GOOGLE_PLAY',
      'google_play:2:direct',
      '2026-12-07T10:00:00.000Z',
    );
    await seedDays(PLAY_US, fortyDays, (keyword, day) =>
      day >= dayOf('2026-12-08')
        ? alternate([...ownApps(keyword)].reverse(), day)
        : calm(keyword, day),
    );

    await run();

    expect(await rowOn('2026-12-07')).toMatchObject({ sourceShift: 0 });
    expect(await rowOn('2026-12-08')).toMatchObject({ sourceShift: 100 });
    expect(await rowOn('2026-12-09')).toMatchObject({
      value: 0,
      inherited: 30,
    });
  });

  it('stops inheriting once a keyword has two weeks in the new source', async () => {
    await seedOctoberEpochs();
    await seedEpoch(
      'GOOGLE_PLAY',
      'google_play:2:direct',
      '2026-11-20T10:00:00.000Z',
    );
    await seedDays(PLAY_US, fortyDays, calm);

    await run();

    expect(await rowOn('2026-12-05')).toMatchObject({
      inherited: 30,
      value: 0,
    });
    expect(await rowOn('2026-12-06')).toMatchObject({
      inherited: 0,
      value: 0,
    });
  });

  it('starts at the first epoch and judges it against inherited history', async () => {
    await seedEpoch(
      'GOOGLE_PLAY',
      'google_play:1:direct',
      '2026-12-08T09:00:00.000Z',
    );
    await seedDays(PLAY_US, fortyDays, calm);
    await seedDays(APP_STORE_US, fortyDays, calm);

    await run();

    const rows = await rowsOf();
    expect(rows.map((row) => toDateKey(row.day))).toEqual([
      '2026-12-08',
      '2026-12-09',
    ]);
    for (const row of rows) {
      expect(row).toMatchObject({
        skipped: 'source-change',
        sourceShift: 0,
        inherited: 30,
      });
    }
    expect(await rowsOf(APP_STORE_US)).toEqual([]);
    expect(
      await prisma.searchSourceEpoch.findMany({
        where: { store: 'APP_STORE' },
      }),
    ).toEqual([
      { store: 'APP_STORE', source: 'app_store:1:direct', firstSeenAt: NOW },
    ]);
  });

  it('marks every day thin without two weeks of history', async () => {
    await seedOctoberEpochs();
    await seedDays(PLAY_US, daysBetween(dayOf('2026-11-30'), LAST_DAY), calm);

    await run();

    const rows = await rowsOf();
    expect(rows).toHaveLength(7);
    for (const row of rows) {
      expect(row).toMatchObject({ skipped: 'thin', baselined: 0, value: null });
    }
  });

  it('never rewrites a stored day', async () => {
    await seedOctoberEpochs();
    const ids = await seedDays(PLAY_US, fortyDays, calm);
    await run();
    const stored = await rowOn('2026-12-09');

    await prisma.serpEntry.updateMany({
      where: { keywordId: { in: ids }, date: LAST_DAY, position: 1 },
      data: { storeAppId: 'newcomer' },
    });

    await expect(run(new Date('2026-12-10T23:59:00.000Z'))).resolves.toEqual({
      days: 7,
      rows: 0,
      scored: 0,
    });
    expect(await rowOn('2026-12-09')).toEqual(stored);
    expect(await rowOn('2026-12-10')).toBeUndefined();
  });

  it('counts only the rows it stored when two runs race', async () => {
    await seedOctoberEpochs();
    await seedDays(PLAY_US, fortyDays, calm);

    const runs = await Promise.all([run(), run()]);

    expect(await rowsOf()).toHaveLength(7);
    expect(runs.reduce((sum, { rows }) => sum + rows, 0)).toBe(7);
    expect(runs.reduce((sum, { scored }) => sum + scored, 0)).toBe(7);
  });

  it('scores at most the last seven days', async () => {
    await seedOctoberEpochs();
    await seedDays(
      PLAY_US,
      daysBetween(dayOf(OCTOBER.slice(0, 10)), LAST_DAY),
      calm,
    );

    await run();

    const rows = await rowsOf();
    expect(rows).toHaveLength(7);
    expect(toDateKey(rows[0].day)).toBe('2026-12-03');
  });

  it('keeps markets apart', async () => {
    await seedOctoberEpochs();
    for (const market of [PLAY_US, APP_STORE_US, PLAY_DE]) {
      await seedDays(market, fortyDays, calm);
    }

    await expect(run()).resolves.toEqual({ days: 7, rows: 21, scored: 21 });

    expect(await rowOn('2026-12-09', APP_STORE_US)).toMatchObject({
      source: 'app_store:1:direct',
      value: 0,
    });
    expect(await rowOn('2026-12-09', PLAY_DE)).toMatchObject({
      source: 'google_play:1:direct',
      value: 0,
    });
  });

  it('reads only the top 10', async () => {
    await seedOctoberEpochs();
    await seedDays(PLAY_US, fortyDays, (keyword, day) => {
      const tail = Array.from(
        { length: 40 },
        (_, index) => `${idOf(keyword)}-tail-${index}`,
      );
      const shift = (day.getTime() / DAY_MS) % tail.length;
      return [
        ...(calm(keyword, day) ?? []),
        ...tail.slice(shift),
        ...tail.slice(0, shift),
      ];
    });

    await run();

    expect(await rowOn('2026-12-09')).toMatchObject({
      value: 0,
      meanDistance: 0.48,
    });
  });
});

describe('store index through the pipeline queue (e2e)', () => {
  let harness: PipelineHarness;

  beforeAll(async () => {
    harness = await createPipelineHarness();
  });

  beforeEach(async () => {
    await harness.reset();
    await harness.prisma
      .$executeRaw`TRUNCATE "StoreIndexDay", "SearchSourceEpoch" CASCADE`;
  });

  afterEach(() => harness.settle());

  afterAll(async () => {
    await harness.prisma
      .$executeRaw`TRUNCATE "StoreIndexDay", "SearchSourceEpoch" CASCADE`;
    await harness.close();
  });

  it('records yesterday when its job runs', async () => {
    const today = utcToday();
    const yesterday = addDays(today, -1);
    await harness.prisma.searchSourceEpoch.createMany({
      data: [
        {
          store: 'GOOGLE_PLAY',
          source: 'google_play:1:direct',
          firstSeenAt: addDays(today, -50),
        },
        {
          store: 'APP_STORE',
          source: 'app_store:1:direct',
          firstSeenAt: addDays(today, -50),
        },
      ],
    });
    for (let keyword = 0; keyword < 30; keyword += 1) {
      await harness.prisma.keyword.create({
        data: {
          text: `phrase ${idOf(keyword)}`,
          store: 'GOOGLE_PLAY',
          country: 'us',
          serpEntries: {
            createMany: {
              data: daysBetween(addDays(today, -40), yesterday).flatMap((day) =>
                alternate(ownApps(keyword), day).map((storeAppId, index) => ({
                  date: day,
                  position: index + 1,
                  storeAppId,
                  title: storeAppId,
                  createdAt: new Date(day.getTime() + 3 * 3_600_000),
                })),
              ),
            },
          },
        },
      });
    }

    await harness.resumeQueues();
    await harness.queue(QUEUES.PIPELINE).add(JOBS.STORE_INDEX, {});

    await harness.waitFor(async () => {
      const row = await harness.prisma.storeIndexDay.findFirst({
        where: { store: 'GOOGLE_PLAY', country: 'us', day: yesterday },
      });
      expect(row).toMatchObject({ value: 0, skipped: null });
    }, 25_000);
  });
});
