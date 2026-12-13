import { execSync } from 'child_process';
import { join } from 'path';
import { PrismaClient, Store } from '@prisma/client';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { retainedPositionFacts } from '../src/keywords/keyword-position-facts';
import type { PrismaService } from '../src/prisma/prisma.service';
import { testDb } from './helpers/test-db';

const KEYWORDS = 1318;
const DAYS = 25;
const STATEMENT_LIMIT = '5s';

describe('retainedPositionFacts under stale statistics (e2e)', () => {
  let prisma: PrismaClient;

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

  afterAll(async () => {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "KeywordRanking" RESET (autovacuum_enabled)',
    );
    await prisma.$executeRawUnsafe('ANALYZE "KeywordRanking"');
    await prisma.$disconnect();
  });

  const seedApp = (storeAppId: string) =>
    prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId,
        country: 'us',
        name: storeAppId,
      },
    });

  const seedKeywords = (prefix: string, count: number) =>
    prisma.$executeRaw`
      INSERT INTO "Keyword" ("id", "text", "store", "country")
      SELECT ${prefix} || n, ${prefix} || ' phrase ' || n, 'GOOGLE_PLAY', 'us'
      FROM generate_series(1, ${count}::int) n`;

  const seedRankings = (
    appId: string,
    prefix: string,
    keywords: number,
    days: number,
  ) =>
    prisma.$executeRaw`
      INSERT INTO "KeywordRanking"
        ("appId", "workspaceId", "keywordId", "date", "position")
      SELECT ${appId}, ${DEFAULT_WORKSPACE_ID}, ${prefix} || k,
             DATE '2026-11-19' + d,
             CASE WHEN (k + d) % 5 = 0 THEN NULL ELSE 1 + (k * d) % 30 END
      FROM generate_series(1, ${keywords}::int) k,
           generate_series(0, ${days - 1}::int) d`;

  it('answers a large app within seconds when statistics describe a small table', async () => {
    const small = await seedApp('small.app');
    await seedKeywords('small-', 10);
    await seedRankings(small.id, 'small-', 10, 1);
    await prisma.$executeRawUnsafe('ANALYZE "KeywordRanking"');
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "KeywordRanking" SET (autovacuum_enabled = false)',
    );

    const large = await seedApp('large.app');
    await seedKeywords('large-', KEYWORDS);
    await seedRankings(large.id, 'large-', KEYWORDS, DAYS);
    const keywordIds = Array.from(
      { length: KEYWORDS },
      (_, index) => `large-${index + 1}`,
    );

    const facts = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(
          `SET LOCAL statement_timeout = '${STATEMENT_LIMIT}'`,
        );
        return retainedPositionFacts(
          tx as unknown as PrismaService,
          large.id,
          keywordIds,
        );
      },
      { timeout: 10_000 },
    );

    expect(facts.size).toBe(KEYWORDS);
    expect(facts.get('large-30')).toEqual({
      bestPosition: 1,
      daysInTier: 4,
      latestPosition: 1,
      latestDate: '2026-12-13',
    });
    expect(facts.get('large-29')).toEqual({
      bestPosition: 1,
      daysInTier: 3,
      latestPosition: 7,
      latestDate: '2026-12-13',
    });
    expect(facts.get('large-2')).toEqual({
      bestPosition: 1,
      daysInTier: null,
      latestPosition: 19,
      latestDate: '2026-12-13',
    });
    expect(facts.get('large-1')).toEqual({
      bestPosition: 1,
      daysInTier: null,
      latestPosition: null,
      latestDate: '2026-12-13',
    });
  });
});
