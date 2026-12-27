import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { LATEST_HOME_LISTING } from '../src/apps/listing';
import {
  newestHomeRaws,
  newestSnapshots,
  type StoredListing,
} from '../src/apps/newest-home-snapshots';
import { AppsService } from '../src/apps/apps.service';
import { CategoryRanksService } from '../src/category-ranks/category-ranks.service';
import { CrossTenantAccess } from '../src/common/tenancy/cross-tenant-access';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { CompetitorsService } from '../src/competitors/competitors.service';
import { loadBrandProfile } from '../src/keywords/keyword-brand-profile';
import { PrismaService } from '../src/prisma/prisma.service';
import { NO_STORE_REGISTRY } from './helpers/no-store-registry';
import { rowsReadFrom, statementsSent } from './helpers/rows-read';
import { asWorkspace } from './helpers/tenancy';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';

const OTHER_WORKSPACE = 'ws_newest_home_other';
const DAY_MS = 86_400_000;
const NEWEST = new Date('2026-12-20T06:00:00.000Z');
const CAPTURES = 900;
const APP_IDS = [
  'many',
  'one',
  'bare',
  'markets-only',
  'localized-only',
  'other',
];

const RIVAL_IDS = ['rival', 'bare-rival'];

interface Capture {
  appId: string;
  genre: number;
  daysOld?: number;
  country?: string;
  localization?: string;
}

const captureOf = ({
  appId,
  genre,
  daysOld = 0,
  country,
  localization,
}: Capture) => ({
  appId,
  country,
  localization,
  title: appId,
  subtitle: `Genre ${genre}`,
  description: appId,
  ratingAvg: 4.25,
  ratingCount: genre,
  ratingHistogram: { 1: 2, 5: genre },
  installs: 5_000_000_000n + BigInt(genre),
  price: 2.99,
  version: '1.2.3',
  releasedAt: new Date('2020-02-29T10:11:12.345Z'),
  storeUpdatedAt: new Date('2026-12-01T00:00:00.000Z'),
  raw: { primaryGenreId: genre, price: 0 },
  capturedAt: new Date(NEWEST.getTime() - daysOld * DAY_MS),
});

const CAPTURED: Capture[] = [
  ...Array.from({ length: CAPTURES }, (_, daysOld) => ({
    appId: 'many',
    genre: 6000 + daysOld,
    daysOld: daysOld + 1,
  })),
  { appId: 'many', genre: 7001, country: 'gb' },
  { appId: 'many', genre: 7002, localization: 'es-MX' },
  { appId: 'many', genre: 7003, country: 'gb', localization: 'fr-FR' },
  { appId: 'one', genre: 6014, daysOld: 40 },
  { appId: 'markets-only', genre: 7004, country: 'gb' },
  { appId: 'localized-only', genre: 7005, localization: 'es-MX' },
  { appId: 'other', genre: 6018 },
  { appId: 'rival', genre: 6021, daysOld: 1 },
  { appId: 'rival', genre: 6022, daysOld: 2 },
  { appId: 'rival', genre: 7006, country: 'gb' },
];

describe('Newest home snapshots (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;

  const acrossTenants = <T>(work: () => Promise<T>) =>
    app
      .get(CrossTenantAccess)
      .becauseThisWorkIsNotOwnedByOneWorkspace('the spec reads both', work);

  const read = (appIds: readonly string[]) =>
    newestHomeRaws(app.get(PrismaService), appIds);

  const genresIn = async (listing: StoredListing) => {
    const newest = await acrossTenants(() =>
      newestSnapshots(app.get(PrismaService), APP_IDS, listing),
    );
    return Object.fromEntries(
      [...newest].map(([id, { raw }]) => [
        id,
        (raw as { primaryGenreId: number }).primaryGenreId,
      ]),
    );
  };

  const clear = async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App" RESTART IDENTITY CASCADE',
    );
    await prisma.workspace.deleteMany({ where: { id: OTHER_WORKSPACE } });
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(NO_STORE_REGISTRY)
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    await settleBootRegistration(app);

    prisma = testDb();
    await clear();
    for (const [id, name] of [
      [DEFAULT_WORKSPACE_ID, 'Default'],
      [OTHER_WORKSPACE, 'Other'],
    ]) {
      await prisma.workspace.upsert({
        where: { id },
        update: {},
        create: { id, name },
      });
    }
    await prisma.app.createMany({
      data: APP_IDS.map((id) => ({
        id,
        workspaceId: id === 'other' ? OTHER_WORKSPACE : DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: `newest-${id}`,
        country: 'us',
        name: id,
      })),
    });
    for (const [index, id] of RIVAL_IDS.entries()) {
      await prisma.app.create({
        data: {
          id,
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.APP_STORE,
          storeAppId: `newest-${id}`,
          country: 'us',
          name: id,
          isCompetitor: true,
          primaryAppId: 'many',
          createdAt: new Date(NEWEST.getTime() + index),
        },
      });
    }
    await prisma.appSnapshot.createMany({ data: CAPTURED.map(captureOf) });
    await prisma.$executeRawUnsafe('ANALYZE "AppSnapshot", "App"');
  });

  afterAll(async () => {
    await clear();
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('answers what the nested newest listing read answered', async () => {
    const [nested, newest] = await acrossTenants(() =>
      Promise.all([
        app.get(PrismaService).app.findMany({
          where: { id: { in: APP_IDS } },
          select: {
            id: true,
            snapshots: { ...LATEST_HOME_LISTING, select: { raw: true } },
          },
        }),
        read(APP_IDS),
      ]),
    );

    expect(newest).toEqual(
      new Map(
        nested.flatMap(({ id, snapshots }) =>
          snapshots.map(({ raw }) => [id, raw] as const),
        ),
      ),
    );
    expect([...newest.keys()].sort()).toEqual(['many', 'one', 'other']);
    expect(newest.get('many')).toEqual({ primaryGenreId: 6000, price: 0 });
  });

  it('answers only the apps of the workspace it runs in', async () => {
    const own = await asWorkspace(app, () => read(APP_IDS));
    const other = await asWorkspace(app, () => read(APP_IDS), OTHER_WORKSPACE);

    expect([...own.keys()].sort()).toEqual(['many', 'one']);
    expect([...other.keys()]).toEqual(['other']);
  });

  it('answers each app once and sends nothing for no app', async () => {
    const repeated = await asWorkspace(app, () => read(['one', 'one', 'gone']));
    expect([...repeated.keys()]).toEqual(['one']);

    const sent = await statementsSent(app.get(PrismaService), async () => {
      await expect(asWorkspace(app, () => read([]))).resolves.toEqual(
        new Map(),
      );
    });
    expect(sent).toEqual([]);
  });

  it('reads one stored snapshot per app for the category charts', async () => {
    const statements = await statementsSent(
      app.get(PrismaService),
      async () => {
        const buckets = await asWorkspace(app, () =>
          app.get(CategoryRanksService).buckets(APP_IDS),
        );
        expect(new Set(buckets.map(({ genre }) => genre))).toEqual(
          new Set(['6000', '6014', 'overall']),
        );
      },
    );

    expect(statements).toHaveLength(1);
    await expect(
      rowsReadFrom(prisma, statements[0], 'AppSnapshot'),
    ).resolves.toBe(2);
  });

  it('answers the whole newest home row of each app as the nested read does', async () => {
    const [nested, newest] = await acrossTenants(() =>
      Promise.all([
        app.get(PrismaService).app.findMany({
          where: { id: { in: APP_IDS } },
          select: { id: true, snapshots: LATEST_HOME_LISTING },
        }),
        newestSnapshots(app.get(PrismaService), APP_IDS),
      ]),
    );

    expect(newest).toEqual(
      new Map(
        nested.flatMap(({ id, snapshots }) =>
          snapshots.map((snapshot) => [id, snapshot] as const),
        ),
      ),
    );
    expect([...newest.keys()].sort()).toEqual(['many', 'one', 'other']);
    expect(newest.get('one')?.installs).toBe(5_000_006_014n);
  });

  it('answers one market without the home listing or another localization', async () => {
    await expect(
      genresIn({ country: 'gb', localization: null }),
    ).resolves.toEqual({ many: 7001, 'markets-only': 7004 });
    await expect(
      genresIn({ country: 'gb', localization: 'fr-FR' }),
    ).resolves.toEqual({ many: 7003 });
    await expect(
      genresIn({ country: null, localization: 'es-MX' }),
    ).resolves.toEqual({ many: 7002, 'localized-only': 7005 });
  });

  it('answers whole rows only of the workspace it runs in', async () => {
    const own = await asWorkspace(app, () =>
      newestSnapshots(app.get(PrismaService), APP_IDS),
    );

    expect([...own.keys()].sort()).toEqual(['many', 'one']);
  });

  it.each([
    ['home', undefined, 3],
    ['one market', { country: 'gb', localization: null }, 2],
    ['one localization', { country: 'gb', localization: 'fr-FR' }, 1],
  ])(
    'reads one stored row per app for %s',
    async (_, listing, expectedRows) => {
      const statements = await statementsSent(app.get(PrismaService), () =>
        acrossTenants(() =>
          newestSnapshots(app.get(PrismaService), APP_IDS, listing),
        ),
      );

      expect(statements).toHaveLength(1);
      await expect(
        rowsReadFrom(prisma, statements[0], 'AppSnapshot'),
      ).resolves.toBe(expectedRows);
    },
  );

  const capturedAt = (daysOld: number) =>
    new Date(NEWEST.getTime() - daysOld * DAY_MS).toISOString();

  const snapshotReads = async (work: () => Promise<unknown>) => {
    const sent = await statementsSent(app.get(PrismaService), () =>
      asWorkspace(app, work),
    );
    const reads = sent.filter(({ sql }) => sql.includes('"AppSnapshot"'));
    return Promise.all(
      reads.map((read) => rowsReadFrom(prisma, read, 'AppSnapshot')),
    );
  };

  it('reads one stored snapshot per app for the app list', async () => {
    const rows = await snapshotReads(async () => {
      const listed = await app.get(AppsService).list();
      expect(
        Object.fromEntries(listed.map((item) => [item.id, item.capturedAt])),
      ).toEqual({
        many: capturedAt(1),
        one: capturedAt(40),
        bare: null,
        'markets-only': null,
        'localized-only': null,
      });
    });

    expect(rows).toEqual([2]);
  });

  it('reads one stored snapshot per app for an app and its competitors', async () => {
    const rows = await snapshotReads(async () => {
      const detail = await app.get(AppsService).detail('many');
      expect(detail.latestSnapshot?.capturedAt).toBe(capturedAt(1));
      expect(
        detail.competitors.map(({ id, latestSnapshot }) => [
          id,
          latestSnapshot?.capturedAt ?? null,
        ]),
      ).toEqual([
        ['rival', capturedAt(1)],
        ['bare-rival', null],
      ]);
    });

    expect(rows).toEqual([2]);
  });

  it('opens an app that was never captured', async () => {
    const rows = await snapshotReads(async () => {
      const detail = await app.get(AppsService).detail('bare');
      expect(detail.latestSnapshot).toBeNull();
    });

    expect(rows).toEqual([0]);
  });

  it('reads one stored snapshot per app for one market of an app', async () => {
    const rows = await snapshotReads(async () => {
      const detail = await app.get(AppsService).detail('many', 'gb');
      expect(detail.latestSnapshot?.capturedAt).toBe(capturedAt(0));
      expect(
        detail.competitors.map(({ latestSnapshot }) => latestSnapshot !== null),
      ).toEqual([true, false]);
    });

    expect(rows).toEqual([1, 1]);
  });

  it('reads one stored snapshot per app for the competitor list', async () => {
    const rows = await snapshotReads(async () => {
      const rivals = await app.get(CompetitorsService).list('many');
      expect(
        rivals.map(({ id, latestSnapshot }) => [
          id,
          latestSnapshot?.capturedAt ?? null,
        ]),
      ).toEqual([
        ['rival', capturedAt(1)],
        ['bare-rival', null],
      ]);
    });

    expect(rows).toEqual([1]);
  });

  it('reads one stored snapshot to add a competitor that is already there', async () => {
    const rows = await snapshotReads(async () => {
      await prisma.app.update({
        where: { id: 'rival' },
        data: { storeAppId: '1500855883' },
      });
      const rival = await app
        .get(CompetitorsService)
        .add('many', 'https://apps.apple.com/us/app/rival/id1500855883');
      expect(rival.latestSnapshot?.capturedAt).toBe(capturedAt(1));
    });

    expect(rows).toEqual([1]);
  });

  it('reads one stored snapshot for a category history', async () => {
    const rows = await snapshotReads(() =>
      app.get(CategoryRanksService).history('many', {}),
    );

    expect(rows).toEqual([1]);
  });

  it('reads one stored snapshot for the brand words of an app', async () => {
    const rows = await snapshotReads(() =>
      loadBrandProfile(app.get(PrismaService), {
        id: 'many',
        store: Store.APP_STORE,
      }),
    );

    expect(rows).toEqual([1]);
  });
});
