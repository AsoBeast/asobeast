import { execSync } from 'child_process';
import { join } from 'path';
import { PrismaClient, Store } from '@prisma/client';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { migrationSql } from './helpers/migration-sql';
import { testDb } from './helpers/test-db';

const SCORE = 2;
const STORED_AT = new Date('2026-09-03T03:00:00Z');
const SEP_1 = new Date('2026-09-01T08:00:00Z');
const SEP_2 = new Date('2026-09-02T08:00:00Z');
const SEP_5 = new Date('2026-09-05T08:00:00Z');
const SEP_6 = new Date('2026-09-06T08:00:00Z');

interface StoreDates {
  reviewedAt?: Date;
  repliedAt?: Date;
}

const NEVER_EDITED: StoreDates = { reviewedAt: SEP_1 };
const ANSWERED: StoreDates = { reviewedAt: SEP_1, repliedAt: SEP_2 };
const EDITED_AFTER_REPLY: StoreDates = { reviewedAt: SEP_5, repliedAt: SEP_2 };
const EDITED_BEFORE_REPLY: StoreDates = { reviewedAt: SEP_5, repliedAt: SEP_6 };
const SAME_INSTANT: StoreDates = {
  reviewedAt: STORED_AT,
  repliedAt: STORED_AT,
};
const UNDATED: StoreDates = { repliedAt: SEP_2 };

describe('the review reply facts migration', () => {
  const sql = migrationSql('keep_review_reply_facts');
  const fill = sql.slice(sql.indexOf('UPDATE'));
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
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.facts',
        country: 'us',
        name: 'Play App',
      },
    });
    appId = app.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const create = (reviewId: string, dates: StoreDates) =>
    prisma.review.create({
      data: {
        appId,
        reviewId,
        score: SCORE,
        text: 'Crashes on start',
        createdAt: STORED_AT,
        ...dates,
      },
      select: { id: true },
    });

  const filled = async (dates: StoreDates) => {
    const { id } = await create('g1', dates);
    await prisma.$executeRawUnsafe(fill);
    return prisma.review.findUniqueOrThrow({
      where: { id },
      select: {
        firstReviewedAt: true,
        firstRepliedAt: true,
        scoreAtReply: true,
      },
    });
  };

  it('keeps the date of a review never edited since it was stored', async () => {
    await expect(filled(NEVER_EDITED)).resolves.toEqual({
      firstReviewedAt: SEP_1,
      firstRepliedAt: null,
      scoreAtReply: null,
    });
  });

  it('reads an answered review as answered under the score it has', async () => {
    await expect(filled(ANSWERED)).resolves.toEqual({
      firstReviewedAt: SEP_1,
      firstRepliedAt: SEP_2,
      scoreAtReply: SCORE,
    });
  });

  it('leaves a review edited after its reply without reply facts', async () => {
    await expect(filled(EDITED_AFTER_REPLY)).resolves.toEqual({
      firstReviewedAt: null,
      firstRepliedAt: null,
      scoreAtReply: null,
    });
  });

  it('keeps the reply facts of a review edited before its reply', async () => {
    await expect(filled(EDITED_BEFORE_REPLY)).resolves.toEqual({
      firstReviewedAt: null,
      firstRepliedAt: SEP_6,
      scoreAtReply: SCORE,
    });
  });

  it('counts a review stored and answered in the same instant as known', async () => {
    await expect(filled(SAME_INSTANT)).resolves.toEqual({
      firstReviewedAt: STORED_AT,
      firstRepliedAt: STORED_AT,
      scoreAtReply: SCORE,
    });
  });

  it('leaves an undated review unknown', async () => {
    await expect(filled(UNDATED)).resolves.toEqual({
      firstReviewedAt: null,
      firstRepliedAt: null,
      scoreAtReply: null,
    });
  });

  it('never fills one reply column without the other', async () => {
    const cases = [
      NEVER_EDITED,
      ANSWERED,
      EDITED_AFTER_REPLY,
      EDITED_BEFORE_REPLY,
      UNDATED,
    ];
    for (const [index, dates] of cases.entries()) {
      await create(`g${index}`, dates);
    }

    await prisma.$executeRawUnsafe(fill);

    const rows = await prisma.review.findMany({
      select: { firstRepliedAt: true, scoreAtReply: true },
    });
    expect(rows).toHaveLength(cases.length);
    expect(rows.filter((row) => row.firstRepliedAt !== null)).toHaveLength(2);
    expect(
      rows.filter(
        (row) => (row.firstRepliedAt === null) !== (row.scoreAtReply === null),
      ),
    ).toEqual([]);
  });
});
