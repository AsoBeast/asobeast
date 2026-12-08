import { execSync } from 'child_process';
import { join } from 'path';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { migrationSql } from './helpers/migration-sql';
import { testDb } from './helpers/test-db';

describe('the unread subtitle migration', () => {
  const sql = migrationSql('record_unread_subtitles');
  const backfill = sql.slice(sql.indexOf('UPDATE'));
  let prisma: PrismaClient;
  let appId: string;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '493145008',
        country: 'gb',
        name: 'Headspace',
      },
    });
    appId = app.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const backfilled = async (
    raw: Prisma.InputJsonValue,
    subtitle: string | null = null,
  ) => {
    const { id } = await prisma.appSnapshot.create({
      data: { appId, title: 'Headspace', description: 'Text', subtitle, raw },
      select: { id: true },
    });
    await prisma.$executeRawUnsafe(backfill);
    return prisma.appSnapshot.findUniqueOrThrow({
      where: { id },
      select: { subtitleUnread: true, raw: true },
    });
  };

  it('moves the marker of a subtitle that was never read into the column', async () => {
    await expect(
      backfilled({ icon: 'icon.png', subtitleUnread: true }),
    ).resolves.toEqual({ subtitleUnread: true, raw: { icon: 'icon.png' } });
  });

  it('reads a marked subtitle that was filled in later as known', async () => {
    await expect(
      backfilled({ subtitleUnread: true }, 'Mental Health, Stress, Anxiety'),
    ).resolves.toEqual({ subtitleUnread: false, raw: {} });
  });

  it('drops a marker that is not true without marking the row', async () => {
    await expect(backfilled({ subtitleUnread: 'true' })).resolves.toEqual({
      subtitleUnread: false,
      raw: {},
    });
  });

  it('leaves a payload without the marker as it is', async () => {
    await expect(backfilled({ icon: 'icon.png' })).resolves.toEqual({
      subtitleUnread: false,
      raw: { icon: 'icon.png' },
    });
  });
});
