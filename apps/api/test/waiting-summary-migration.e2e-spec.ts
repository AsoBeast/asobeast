import { execSync } from 'child_process';
import { join } from 'path';
import { ActionRule } from '@asobeast/shared';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { migrationSql } from './helpers/migration-sql';
import { testDb } from './helpers/test-db';

const WRITTEN_AT = new Date('2026-12-20T08:00:00.000Z');
const SUMMARY = {
  aiExplanation: 'Check the title first, 21 characters are free.',
  aiModel: 'gpt-test',
  aiGeneratedAt: WRITTEN_AT,
};
const CLEARED = { aiExplanation: null, aiModel: null, aiGeneratedAt: null };

const UNCOVERED: ActionRule = 'keyword.add_uncovered';
const PUSH: ActionRule = 'keyword.push_to_top10';
const DROP: ActionRule = 'rank.investigate_unexplained_drop';

describe('the waiting action summaries migration', () => {
  const sql = migrationSql('clear_waiting_action_summaries');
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
      'TRUNCATE TABLE "App" RESTART IDENTITY CASCADE',
    );
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.words',
        country: 'us',
      },
    });
    appId = app.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const migrated = async (
    rule: ActionRule,
    evidence: Prisma.InputJsonObject,
  ) => {
    const stored = await prisma.actionItem.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        appId,
        rule,
        category: 'metadata',
        store: Store.GOOGLE_PLAY,
        country: 'us',
        fingerprint: 'fingerprint',
        priority: 'high',
        impact: 71,
        formulaVersion: 'actions-v1',
        evidence: { rule, ...evidence },
        lastSeenAt: WRITTEN_AT,
        ...SUMMARY,
      },
    });
    await prisma.$executeRawUnsafe(sql);
    const now = await prisma.actionItem.findUniqueOrThrow({
      where: { id: stored.id },
    });
    return { stored, now };
  };

  it.each<[string, ActionRule, Prisma.InputJsonObject]>([
    ['held', UNCOVERED, { heldBy: 'rank.investigate_unexplained_drop' }],
    ['held push', PUSH, { heldBy: 'serp.hold_volatile' }],
    ['blocked', UNCOVERED, { blockedBy: ['policy-term'] }],
    ['blocked push', PUSH, { blockedBy: [] }],
    [
      'held and blocked',
      UNCOVERED,
      { blockedBy: ['too-long'], heldBy: 'serp.hold_volatile' },
    ],
  ])('clears the summary of a %s keyword', async (_name, rule, evidence) => {
    const { stored, now } = await migrated(rule, evidence);

    expect(now).toEqual({ ...stored, ...CLEARED });
  });

  it.each<[string, ActionRule, Prisma.InputJsonObject]>([
    ['a keyword to add', UNCOVERED, { placements: [{ field: 'title' }] }],
    ['a keyword to push', PUSH, { latestPosition: 14 }],
    ['a possible brand', UNCOVERED, { blockedBy: ['possible-brand'] }],
    [
      'a held possible brand',
      UNCOVERED,
      { blockedBy: ['possible-brand'], heldBy: 'serp.hold_volatile' },
    ],
    ['a drop', DROP, { country: 'us' }],
  ])('keeps the summary of %s', async (_name, rule, evidence) => {
    const { stored, now } = await migrated(rule, evidence);

    expect(now).toEqual(stored);
  });
});
