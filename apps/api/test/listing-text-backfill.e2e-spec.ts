import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ListingTextBackfillService } from '../src/changes/listing-text-backfill.service';
import { textHash } from '../src/changes/listing-texts';
import { CrossTenantAccess } from '../src/common/tenancy/cross-tenant-access';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import type { Env } from '../src/config/env';
import { RetentionService } from '../src/jobs/retention.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TEST_SNAPSHOT_RETENTION_DAYS = 10;

describe('ListingTextBackfillService (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let backfill: ListingTextBackfillService;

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
    await settleBootRegistration(app);

    prisma = testDb();
    backfill = app.get(ListingTextBackfillService);
  });

  beforeEach(async () => {
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.workspace.deleteMany({
      where: { id: { not: DEFAULT_WORKSPACE_ID } },
    });
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const createApp = (workspaceId = DEFAULT_WORKSPACE_ID, storeAppId = '1001') =>
    prisma.app.create({
      data: {
        workspaceId,
        store: Store.APP_STORE,
        storeAppId,
        country: 'us',
        name: `App ${storeAppId}`,
      },
    });

  it('computes the exact same SHA-256 digest in PostgreSQL and Node for Cyrillic and emoji text', async () => {
    const sample = 'Привет, мир! 🚀';
    const [row] = await prisma.$queryRaw<[{ hash: string; emptyHash: string }]>`
      SELECT
        encode(sha256(convert_to(${sample}, 'UTF8')), 'hex') AS "hash",
        encode(sha256(convert_to('', 'UTF8')), 'hex') AS "emptyHash"
    `;

    expect(row.hash).toBe(textHash(sample));
    expect(row.emptyHash).toBe(textHash(''));
  });

  it('stores each distinct text version once across listings and links events per market and localization', async () => {
    const now = new Date();
    const t1 = new Date(now.getTime() - 3 * HOUR_MS);
    const t2 = new Date(now.getTime() - 2 * HOUR_MS);
    const t3 = new Date(now.getTime() - 1 * HOUR_MS);
    const appRow = await createApp();
    const unicodeDesc = 'Привет, мир! 🚀';

    await prisma.appSnapshot.createMany({
      data: [
        {
          appId: appRow.id,
          country: null,
          localization: null,
          title: 'Mine',
          summary: null,
          description: 'Initial body',
          raw: { payload: 'must-not-be-loaded' },
          capturedAt: t1,
        },
        {
          appId: appRow.id,
          country: null,
          localization: null,
          title: 'Mine',
          summary: 'First short',
          description: unicodeDesc,
          raw: {},
          capturedAt: t2,
        },
        {
          appId: appRow.id,
          country: null,
          localization: null,
          title: 'Mine',
          summary: 'Second short',
          description: unicodeDesc,
          raw: {},
          capturedAt: t3,
        },
        {
          appId: appRow.id,
          country: 'de',
          localization: null,
          title: 'Mine DE',
          summary: 'Kurz',
          description: 'German v1',
          raw: {},
          capturedAt: t1,
        },
        {
          appId: appRow.id,
          country: 'de',
          localization: null,
          title: 'Mine DE',
          summary: 'Kurz neu',
          description: 'German v2',
          raw: {},
          capturedAt: t2,
        },
        {
          appId: appRow.id,
          country: 'de',
          localization: 'de',
          title: 'Mine de',
          summary: null,
          description: 'Lokal alt',
          raw: {},
          capturedAt: t1,
        },
        {
          appId: appRow.id,
          country: 'de',
          localization: 'de',
          title: 'Mine de',
          summary: null,
          description: 'Lokal neu',
          raw: {},
          capturedAt: t2,
        },
      ],
    });

    const [homeDescEv, homeSumEv, marketDescEv, locDescEv] = await Promise.all([
      prisma.changeEvent.create({
        data: {
          appId: appRow.id,
          country: null,
          localization: null,
          field: 'description',
          before: String('Initial body'.length),
          after: String(unicodeDesc.length),
          capturedAt: t2,
        },
      }),
      prisma.changeEvent.create({
        data: {
          appId: appRow.id,
          country: null,
          localization: null,
          field: 'summary',
          before: null,
          after: String('First short'.length),
          capturedAt: t2,
        },
      }),
      prisma.changeEvent.create({
        data: {
          appId: appRow.id,
          country: 'de',
          localization: null,
          field: 'description',
          before: String('German v1'.length),
          after: String('German v2'.length),
          capturedAt: t2,
        },
      }),
      prisma.changeEvent.create({
        data: {
          appId: appRow.id,
          country: 'de',
          localization: 'de',
          field: 'description',
          before: String('Lokal alt'.length),
          after: String('Lokal neu'.length),
          capturedAt: t2,
        },
      }),
    ]);

    const processed = await backfill.backfill(now);
    expect(processed.count).toBeGreaterThan(0);
    expect(processed.complete).toBe(true);

    const storedRows = await prisma.listingText.findMany({
      where: { appId: appRow.id },
      orderBy: [{ field: 'asc' }, { text: 'asc' }],
    });
    expect(
      storedRows.filter((row) => row.field === 'description'),
    ).toHaveLength(6);
    expect(storedRows.filter((row) => row.field === 'summary')).toHaveLength(4);

    const loadEvent = (id: string) =>
      prisma.changeEvent.findUniqueOrThrow({
        where: { id },
        include: { beforeText: true, afterText: true },
      });

    const linkedHomeDesc = await loadEvent(homeDescEv.id);
    expect(linkedHomeDesc.beforeText?.text).toBe('Initial body');
    expect(linkedHomeDesc.afterText?.text).toBe(unicodeDesc);
    expect(linkedHomeDesc.afterText?.hash).toBe(textHash(unicodeDesc));

    const linkedHomeSum = await loadEvent(homeSumEv.id);
    expect(linkedHomeSum.beforeTextId).toBeNull();
    expect(linkedHomeSum.afterText?.text).toBe('First short');

    const linkedMarketDesc = await loadEvent(marketDescEv.id);
    expect(linkedMarketDesc.beforeText?.text).toBe('German v1');
    expect(linkedMarketDesc.afterText?.text).toBe('German v2');

    const linkedLocDesc = await loadEvent(locDescEv.id);
    expect(linkedLocDesc.beforeText?.text).toBe('Lokal alt');
    expect(linkedLocDesc.afterText?.text).toBe('Lokal neu');

    const textsBeforeSecondRun = await prisma.listingText.count({
      where: { appId: appRow.id },
    });
    const secondRun = await backfill.backfill(now);
    expect(secondRun).toEqual({ count: 0, complete: true });
    const textsAfterSecondRun = await prisma.listingText.count({
      where: { appId: appRow.id },
    });
    expect(textsAfterSecondRun).toBe(textsBeforeSecondRun);
  });

  it('links the after side alone when the earlier snapshot is gone and leaves mismatched events unlinked', async () => {
    const now = new Date();
    const t2 = new Date(now.getTime() - 1 * DAY_MS);
    const appRow = await createApp(DEFAULT_WORKSPACE_ID, '1002');

    await prisma.appSnapshot.create({
      data: {
        appId: appRow.id,
        country: null,
        localization: null,
        title: 'Mine',
        summary: null,
        description: 'Surviving after text',
        raw: {},
        capturedAt: t2,
      },
    });

    const outsideWindowAt = new Date(now.getTime() - 20 * DAY_MS);
    const [afterOnlyEv, mismatchEv, outsideWindowEv] = await Promise.all([
      prisma.changeEvent.create({
        data: {
          appId: appRow.id,
          field: 'description',
          before: '20',
          after: String('Surviving after text'.length),
          capturedAt: t2,
        },
      }),
      prisma.changeEvent.create({
        data: {
          appId: appRow.id,
          field: 'description',
          before: '5',
          after: '999',
          capturedAt: t2,
        },
      }),
      prisma.changeEvent.create({
        data: {
          appId: appRow.id,
          field: 'description',
          before: null,
          after: String('Surviving after text'.length),
          capturedAt: outsideWindowAt,
        },
      }),
    ]);

    await backfill.backfill(now);

    const linkedAfterOnly = await prisma.changeEvent.findUniqueOrThrow({
      where: { id: afterOnlyEv.id },
      include: { beforeText: true, afterText: true },
    });
    expect(linkedAfterOnly.beforeTextId).toBeNull();
    expect(linkedAfterOnly.beforeText).toBeNull();
    expect(linkedAfterOnly.afterText?.text).toBe('Surviving after text');

    const unlinked = await prisma.changeEvent.findUniqueOrThrow({
      where: { id: mismatchEv.id },
    });
    expect(unlinked.beforeTextId).toBeNull();
    expect(unlinked.afterTextId).toBeNull();

    const outsideWindow = await prisma.changeEvent.findUniqueOrThrow({
      where: { id: outsideWindowEv.id },
    });
    expect(outsideWindow.beforeTextId).toBeNull();
    expect(outsideWindow.afterTextId).toBeNull();

    const secondRun = await backfill.backfill(now);
    expect(secondRun).toEqual({ count: 0, complete: true });
  });

  it('skips an already backfilled app on later runs when no new snapshot or unlinked event arrives', async () => {
    const now = new Date();
    const t1 = new Date(now.getTime() - 2 * DAY_MS);
    const t2 = new Date(now.getTime() - 1 * DAY_MS);
    const appRow = await createApp(DEFAULT_WORKSPACE_ID, '1003');

    await prisma.appSnapshot.create({
      data: {
        appId: appRow.id,
        country: null,
        localization: null,
        title: 'Gated',
        summary: null,
        description: 'Latest version',
        raw: {},
        capturedAt: t2,
      },
    });

    const firstRun = await backfill.backfill(now);
    expect(firstRun).toEqual({ count: 1, complete: true });

    await prisma.appSnapshot.create({
      data: {
        appId: appRow.id,
        country: null,
        localization: null,
        title: 'Gated',
        summary: null,
        description: 'Older historical version',
        raw: {},
        capturedAt: t1,
      },
    });

    const secondRun = await backfill.backfill(now);
    expect(secondRun).toEqual({ count: 0, complete: true });

    const texts = await prisma.listingText.findMany({
      where: { appId: appRow.id },
      select: { text: true },
    });
    expect(texts).toEqual([{ text: 'Latest version' }]);
  });

  it('runs cross tenant inside retention before pruning expired snapshots', async () => {
    const otherWorkspace = 'ws_backfill_other';
    await prisma.workspace.upsert({
      where: { id: otherWorkspace },
      update: {},
      create: { id: otherWorkspace, name: 'Other Workspace' },
    });

    const now = new Date();
    const oldT1 = new Date(now.getTime() - 11 * DAY_MS - 12 * HOUR_MS);
    const oldT2 = new Date(now.getTime() - 11 * DAY_MS - 6 * HOUR_MS);
    const appA = await createApp(DEFAULT_WORKSPACE_ID, '2001');
    const appB = await createApp(otherWorkspace, '2002');

    for (const target of [appA, appB]) {
      await prisma.appSnapshot.createMany({
        data: [
          {
            appId: target.id,
            title: target.name ?? 'App',
            summary: 'Short old',
            description: 'Old description',
            raw: {},
            capturedAt: oldT1,
          },
          {
            appId: target.id,
            title: target.name ?? 'App',
            summary: 'Short new',
            description: 'New description',
            raw: {},
            capturedAt: oldT2,
          },
        ],
      });
    }

    const [evA, evB] = await Promise.all([
      prisma.changeEvent.create({
        data: {
          appId: appA.id,
          field: 'description',
          before: String('Old description'.length),
          after: String('New description'.length),
          capturedAt: oldT2,
        },
      }),
      prisma.changeEvent.create({
        data: {
          appId: appB.id,
          field: 'description',
          before: String('Old description'.length),
          after: String('New description'.length),
          capturedAt: oldT2,
        },
      }),
    ]);

    expect(app.get(RetentionService)).toBeInstanceOf(RetentionService);
    const baseConfig = app.get(ConfigService);
    const retentionConfig = {
      get: (key: keyof Env): unknown =>
        key === 'RETENTION_SNAPSHOTS_DAYS'
          ? TEST_SNAPSHOT_RETENTION_DAYS
          : baseConfig.get<unknown>(key),
    } as unknown as ConfigService<Env, true>;
    const prismaService = app.get(PrismaService);
    const crossTenant = app.get(CrossTenantAccess);
    const windowBackfill = new ListingTextBackfillService(
      prismaService,
      retentionConfig,
      crossTenant,
    );
    const retention = new RetentionService(
      retentionConfig,
      prismaService,
      crossTenant,
      windowBackfill,
    );

    await retention.prune();

    for (const [target, event] of [
      [appA, evA],
      [appB, evB],
    ] as const) {
      const linked = await prisma.changeEvent.findUniqueOrThrow({
        where: { id: event.id },
        include: { beforeText: true, afterText: true },
      });
      expect(linked.beforeText?.text).toBe('Old description');
      expect(linked.afterText?.text).toBe('New description');

      const remainingSnapshots = await prisma.appSnapshot.count({
        where: { appId: target.id },
      });
      expect(remainingSnapshots).toBe(1);
    }

    await prisma.workspace.delete({ where: { id: otherWorkspace } });
  });
});
