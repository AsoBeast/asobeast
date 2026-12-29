import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { AppAuditResult, AuditHistory } from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { AI_CLIENT_RESOLVER } from '../src/ai/openai.client';
import { aiCompletion } from '../src/ai/ai-completion.fixture';
import { stubAiClient } from '../src/ai/ai-client.fixture';

import { obliterateQueues, settleBootRegistration } from './obliterate-queues';
import { asWorkspace } from './helpers/tenancy';
import { AuditService } from '../src/audit/audit.service';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';

const D0 = new Date('2026-07-01T00:00:00.000Z');
const DAY_MS = 86_400_000;

const factor = (result: AppAuditResult, id: string) =>
  result.factors.find((item) => item.id === id);

const AI_RESPONSE = {
  icon: {
    hasText: false,
    elementCount: 'one',
    contrast: 'high',
    similarCompetitorPosition: null,
  },
  screenshots: [
    'Habit tracker streaks',
    'Streak counter daily',
    'Build one habit',
    'See your progress',
    'Gentle reminders',
    'Weekly recap',
  ].map((captionText, index) => ({
    position: index + 1,
    captionText,
    captionReadable: true,
    captionLanguage: 'en',
    message: 'benefit',
  })),
  consistentStyle: true,
};

const fakeAiClient = stubAiClient(
  jest.fn().mockResolvedValue(aiCompletion(AI_RESPONSE)),
  'gpt-4o',
);

describe('AuditController (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_CLIENT_RESOLVER)
      .useValue(() => fakeAiClient)
      .compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await settleBootRegistration(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    api = await ownerAgent(app);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const connectAppStore = () =>
    prisma.storeConnection.upsert({
      where: {
        workspaceId_store: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.APP_STORE,
        },
      },
      update: {},
      create: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        issuerId: 'audit-issuer',
        keyId: 'ABCDEFGHIJ',
        keyFingerprint: '0123456789abcdef',
        credentialCiphertext: 'v1.audit.sealed',
      },
    });

  const seed = async (): Promise<string> => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '1234567890',
        country: 'us',
        name: 'Habit Tracker',
      },
    });

    await prisma.appSnapshot.create({
      data: {
        appId: created.id,
        title: 'Habit Tracker',
        subtitle: 'Daily Streak Counter',
        description:
          'Build better habits every single day.\n- Loved by 1 million users. Download now to start today.',
        ratingAvg: 4.6,
        ratingCount: 5000,
        storeUpdatedAt: new Date(),
        raw: {
          icon: 'https://cdn.example.com/icon.png',
          screenshots: Array.from({ length: 8 }, (_, i) => `s${i}.png`),
          releaseNotes: 'Bug fixes and improvements.',
          pageExtract: {
            previewVideoUrls: [
              'https://video.example.com/preview-1.mp4',
              'https://video.example.com/preview-2.mp4',
            ],
            appEvents: [
              {
                appEventId: '6822418007',
                title: 'Habit Streak Challenge',
                kind: 'SPECIAL EVENT',
                badge: 'happening',
                startsAt: '2026-11-14T15:00:00.000Z',
                endsAt: '2999-01-01T00:00:00.000Z',
              },
            ],
            featuredStories: [
              {
                storyId: 'story1523947211',
                heading: 'Today',
                title: 'Apps we love this week',
              },
            ],
            editorsChoice: { showsBadge: true, notes: 'Editors Choice' },
            accessibilityStatement:
              'The developer has not yet indicated which accessibility features this app supports. Learn More',
          },
        },
        capturedAt: D0,
      },
    });

    const keywords = [
      { text: 'habit tracker', traffic: 8, difficulty: 3, position: 4 },
      { text: 'streak counter', traffic: 6, difficulty: 4, position: 12 },
      { text: 'daily goals', traffic: 7, difficulty: 2, position: null },
    ];
    for (const kw of keywords) {
      const keyword = await prisma.keyword.create({
        data: { text: kw.text, store: Store.APP_STORE, country: 'us' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: created.id,
          keywordId: keyword.id,
          source: 'MANUAL',
          active: true,
        },
      });
      await prisma.keywordMetric.create({
        data: {
          keywordId: keyword.id,
          date: D0,
          traffic: kw.traffic,
          difficulty: kw.difficulty,
        },
      });
      await prisma.keywordRanking.create({
        data: {
          appId: created.id,
          workspaceId: DEFAULT_WORKSPACE_ID,
          keywordId: keyword.id,
          date: D0,
          position: kw.position,
          depth: 100,
        },
      });
    }

    return created.id;
  };

  it('returns the ten factor score card with ported weights', async () => {
    const id = await seed();

    const response = await api.get(`/apps/${id}/audit`).expect(200);
    const result = response.body as AppAuditResult;

    expect(result.factors).toHaveLength(10);
    expect(factor(result, 'title')?.weight).toBe(20);
    expect(result.totalWeight).toBe(110);
    expect(result.overall).not.toBeNull();
    expect(result.ai.configured).toBe(true);
    expect(result.ai.generatedAt).toBeNull();

    const ratings = factor(result, 'ratings');
    expect(ratings?.score).toBeCloseTo(8.2, 1);

    expect(factor(result, 'keywordField')?.needsInput).toBe(true);
    expect(factor(result, 'keywordField')?.score).toBeNull();
    expect(factor(result, 'keywordField')?.availability).toBe('awaiting-input');
  });

  const seedCompetitor = (
    appId: string,
    storeAppId: string,
    name: string,
    title: string,
    ratingCount: number,
  ) =>
    prisma.app
      .create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.APP_STORE,
          storeAppId,
          country: 'us',
          name,
          isCompetitor: true,
          primaryAppId: appId,
        },
      })
      .then((competitor) =>
        prisma.appSnapshot.create({
          data: {
            appId: competitor.id,
            title,
            description: 'A rival listing.',
            ratingAvg: 4.3,
            ratingCount,
            raw: { screenshots: ['a.png'] },
            capturedAt: D0,
          },
        }),
      );

  it('leaves the competitor checks unanswered without competitors', async () => {
    const id = await seed();

    const result = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;
    const uniqueness = factor(result, 'title')?.checks.find(
      (item) => item.id === 'title-uniqueness',
    );

    expect(uniqueness).toMatchObject({
      score: null,
      status: 'unanswered',
      unlock: { kind: 'competitors' },
    });
  });

  it('benchmarks the rating volume once two competitors carry counts', async () => {
    const id = await seed();
    await seedCompetitor(id, '1111111111', 'Rival One', 'Rival One', 1000);
    await seedCompetitor(id, '2222222222', 'Rival Two', 'Rival Two', 3000);

    const result = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;
    const volume = factor(result, 'ratings')?.checks.find(
      (item) => item.id === 'ratings-volume',
    );

    expect(volume).toMatchObject({ source: 'competitors', score: 10 });
    expect(volume?.detail).toBe(
      'You have 5,000 ratings; the median competitor has 2,000.',
    );
    expect(result.benchmarks?.competitors).toBe(2);
    expect(
      result.benchmarks?.rows.find((row) => row.metric === 'rating-count'),
    ).toMatchObject({ you: 5000, median: 2000, best: 3000 });
  });

  it('reports no benchmarks without competitors', async () => {
    const id = await seed();

    const result = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(result.benchmarks).toBeNull();
  });

  it('proposes no title keyword whose words the listing already holds', async () => {
    const id = await seed();
    await prisma.trackedKeyword.updateMany({
      where: { appId: id, keyword: { text: 'daily goals' } },
      data: { active: false },
    });
    const split = await prisma.keyword.create({
      data: { text: 'daily habit', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: id,
        keywordId: split.id,
        source: 'MANUAL',
        active: true,
      },
    });
    await prisma.keywordMetric.create({
      data: { keywordId: split.id, date: D0, traffic: 7, difficulty: 2 },
    });

    const result = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;
    const titleLength = [
      ...result.recommendations.quickWins,
      ...result.recommendations.highImpact,
      ...result.recommendations.strategic,
    ].find((item) => item.checkId === 'title-length');

    expect(titleLength?.fix).toBe(
      'Titles under 27 characters leave indexed space unused.',
    );
  });

  it('judges no subtitle the store page did not give', async () => {
    const id = await seed();
    const audited = async () =>
      (await api.get(`/apps/${id}/audit`).expect(200)).body as AppAuditResult;
    const read = await audited();
    await prisma.appSnapshot.updateMany({
      where: { appId: id },
      data: { subtitle: null, subtitleUnread: true },
    });

    const result = await audited();
    const advised = [
      ...result.recommendations.quickWins,
      ...result.recommendations.highImpact,
      ...result.recommendations.strategic,
    ];

    expect(advised.map((item) => item.label)).not.toContain('Add a subtitle');
    expect(advised.map((item) => item.factorId)).not.toContain('subtitle');
    expect(factor(result, 'subtitle')).toMatchObject({
      score: null,
      confidence: 0,
      checks: [{ id: 'subtitle-read', status: 'unanswered', unlock: null }],
    });
    expect(result.confidence).toBeLessThan(read.confidence ?? 0);
    expect(result.coveredWeight).toBe(
      read.coveredWeight - (factor(read, 'subtitle')?.weight ?? 0),
    );
  });

  it('carries a fix, an effort, an impact, a lift and a target on every recommendation', async () => {
    const id = await seed();

    const result = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;
    const all = [
      ...result.recommendations.quickWins,
      ...result.recommendations.highImpact,
      ...result.recommendations.strategic,
    ];

    expect(all.length).toBeGreaterThan(0);
    expect(
      all.every(
        (item) =>
          typeof item.fix === 'string' &&
          item.effort !== undefined &&
          item.impact !== undefined &&
          typeof item.lift === 'number' &&
          item.target !== undefined,
      ),
    ).toBe(true);
    expect(result.potential).not.toBeNull();
    expect(result.potential as number).toBeGreaterThanOrEqual(
      result.overall as number,
    );
  });

  it('reports the rubric version, grade, confidence and groups', async () => {
    const id = await seed();

    const response = await api.get(`/apps/${id}/audit`).expect(200);
    const result = response.body as AppAuditResult;

    expect(result.rubricVersion).toBe('v4');
    expect(result.grade).not.toBeNull();
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.confidence).toBeLessThanOrEqual(1);
    expect(result.groups?.map((group) => group.id)).toEqual([
      'discoverability',
      'conversion',
    ]);
    expect(
      result.factors.every(
        (item) =>
          typeof item.confidence === 'number' &&
          item.availability !== undefined,
      ),
    ).toBe(true);
    expect(result.limitations?.map((item) => item.id)).not.toContain(
      'preview-video',
    );
    expect(result.unlocks?.map((item) => item.kind)).toContain('ai-analysis');
  });

  it('keeps every check status inside the published union', async () => {
    const id = await seed();

    const response = await api.get(`/apps/${id}/audit`).expect(200);
    const result = response.body as AppAuditResult;
    const statuses = result.factors.flatMap((item) =>
      item.checks.map((entry) => entry.status),
    );

    expect(statuses.length).toBeGreaterThan(0);
    expect(
      statuses.every((status) =>
        ['pass', 'warn', 'fail', 'unanswered'].includes(status),
      ),
    ).toBe(true);
  });

  it('scores the App Store preview video from the page extract', async () => {
    const id = await seed();

    const result = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(
      result.factors.find((item) => item.id === 'previewVideo'),
    ).toMatchObject({
      availability: 'measured',
      score: 10,
      checks: [
        expect.objectContaining({
          id: 'preview-video-present',
          label: 'Preview video present',
          status: 'pass',
          detail: 'The store page shows 2 preview videos.',
        }),
      ],
    });
  });

  it('fails the App Store preview video when the extract holds none', async () => {
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '2234567890',
        country: 'us',
        name: 'No Preview',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: app.id,
        title: 'No Preview',
        description: 'Build better habits every single day.',
        raw: {
          screenshots: Array.from({ length: 8 }, (_, i) => `s${i}.png`),
          pageExtract: {
            previewVideoUrls: [],
            appEvents: [],
            featuredStories: [],
            editorsChoice: null,
            accessibilityStatement: null,
          },
        },
        capturedAt: D0,
      },
    });

    const result = (await api.get(`/apps/${app.id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(
      result.factors.find((item) => item.id === 'previewVideo'),
    ).toMatchObject({
      availability: 'measured',
      score: 0,
      checks: [
        expect.objectContaining({
          id: 'preview-video-present',
          status: 'fail',
        }),
      ],
    });
  });

  it('shows the App previews limitation when the extract read no media shelf', async () => {
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '4234567890',
        country: 'us',
        name: 'No Media Shelf',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: app.id,
        title: 'No Media Shelf',
        description: 'Build better habits every single day.',
        raw: {
          screenshots: Array.from({ length: 8 }, (_, i) => `s${i}.png`),
          pageExtract: {
            previewVideoUrls: null,
            appEvents: [],
            featuredStories: [],
            editorsChoice: null,
            accessibilityStatement: null,
          },
        },
        capturedAt: D0,
      },
    });

    const result = (await api.get(`/apps/${app.id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(
      result.factors.find((item) => item.id === 'previewVideo'),
    ).toMatchObject({
      checks: [],
      availability: 'not-measurable',
      score: null,
    });
    expect(result.limitations?.map((item) => item.id)).toContain(
      'preview-video-page',
    );
  });

  it('leaves the App Store preview video not measurable without a page extract', async () => {
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '3234567890',
        country: 'us',
        name: 'Legacy Snapshot',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: app.id,
        title: 'Legacy Snapshot',
        description: 'Build better habits every single day.',
        raw: {
          screenshots: Array.from({ length: 8 }, (_, i) => `s${i}.png`),
        },
        capturedAt: D0,
      },
    });

    const result = (await api.get(`/apps/${app.id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(
      result.factors.find((item) => item.id === 'previewVideo'),
    ).toMatchObject({
      checks: [],
      availability: 'not-measurable',
      score: null,
    });
    expect(result.limitations?.map((item) => item.id)).toContain(
      'preview-video-page',
    );
    expect(result.limitations?.map((item) => item.id)).not.toContain(
      'preview-video',
    );
  });

  it('answers the featuring readiness rows from the page extract, the graded checks and the console reads', async () => {
    const id = await seed();
    await connectAppStore();
    await prisma.featuringSync.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        submittedNominations: 1,
        submittedDate: new Date('2026-10-05T09:30:00.000Z'),
        publishStartDate: new Date('2026-11-19T00:00:00.000Z'),
        publishEndDate: new Date('2999-12-19T00:00:00.000Z'),
        promoFilled: 2,
        promoTotal: 3,
        readAt: new Date(),
        eventsNextStart: new Date(Date.now() + 9 * DAY_MS),
        eventsNextEnd: new Date(Date.now() + 20 * DAY_MS),
        eventsReadAt: new Date(),
      },
    });

    const result = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(result.readiness?.items.map((item) => item.id)).toEqual([
      'preview-video',
      'in-app-events',
      'event-freshness',
      'nominations',
      'promotional-text',
      'rating',
      'update-recency',
      'localizations',
      'screenshots',
    ]);
    expect(result.readiness?.items.map((item) => item.status)).toEqual([
      'pass',
      'pass',
      'pass',
      'pass',
      'warn',
      'pass',
      'pass',
      'unmeasurable',
      'pass',
    ]);
    expect(result.readiness?.items[2]).toMatchObject({
      label: 'Event freshness',
      detail: 'The next approved event starts in 9 days.',
    });
    expect(result.readiness?.items[3]).toMatchObject({
      label: 'Nominations',
      detail: 'Submitted 45 days before the publish window.',
      link: null,
    });
    expect(result.readiness?.items[4]).toMatchObject({
      label: 'Promotional text',
      detail: 'Promotional text is set for 2 of 3 localizations.',
      link: null,
    });
    expect(result.readiness?.items[0]).toMatchObject({
      label: 'Preview video',
      detail: 'The store page shows 2 preview videos.',
      link: {
        href: '#factors-conversion',
        label: 'Where the audit scores it',
      },
    });
    expect(result.readiness?.items[1]).toMatchObject({
      label: 'In-app events',
      detail: 'The store page lists 1 in-app event.',
      link: {
        href: 'https://developer.apple.com/app-store/in-app-events/',
        label: 'About in-app events',
      },
    });
    expect(result.readiness?.editorial).toEqual({
      stories: 1,
      editorsChoiceBadge: true,
    });
    expect(result.readiness?.extractAsOf).toBe(D0.toISOString().slice(0, 10));
  });

  it('answers event freshness not measured for a row read before the calendar existed', async () => {
    const id = await seed();
    await connectAppStore();
    await prisma.featuringSync.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        submittedNominations: 1,
        submittedDate: new Date('2026-10-05T09:30:00.000Z'),
        publishStartDate: new Date('2026-11-19T00:00:00.000Z'),
        publishEndDate: new Date('2999-12-19T00:00:00.000Z'),
        readAt: new Date(),
      },
    });

    const result = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;
    const rowOf = (rowId: string) =>
      result.readiness?.items.find((item) => item.id === rowId);

    expect(rowOf('event-freshness')).toMatchObject({
      status: 'unmeasurable',
      detail: null,
    });
    expect(rowOf('nominations')).toMatchObject({ status: 'pass' });
  });

  it('fails the featuring readiness rows the extract shows are missing', async () => {
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '6234567890',
        country: 'us',
        name: 'Bare Extract',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: app.id,
        title: 'Bare Extract',
        description: 'Build better habits every single day.',
        ratingAvg: 4.2,
        ratingCount: 40,
        storeUpdatedAt: new Date(),
        raw: {
          screenshots: Array.from({ length: 8 }, (_, i) => `s${i}.png`),
          pageExtract: {
            previewVideoUrls: [],
            appEvents: [],
            featuredStories: [],
            editorsChoice: null,
            accessibilityStatement: null,
          },
        },
        capturedAt: D0,
      },
    });

    const result = (await api.get(`/apps/${app.id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(result.readiness?.items.map((item) => item.status)).toEqual([
      'fail',
      'fail',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'warn',
      'pass',
      'unmeasurable',
      'pass',
    ]);
    expect(result.readiness?.editorial).toEqual({
      stories: 0,
      editorsChoiceBadge: false,
    });
    expect(
      result.readiness?.items.find((item) => item.id === 'rating')?.detail,
    ).toBe('Average rating is 4.20.');
  });

  it('falls back to the newest home snapshot with an extract for the extract rows', async () => {
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '7234567890',
        country: 'us',
        name: 'Stale Extract',
      },
    });
    await prisma.appSnapshot.createMany({
      data: [
        {
          appId: app.id,
          title: 'Stale Extract',
          description: 'Build better habits every single day.',
          ratingAvg: 4.6,
          ratingCount: 5000,
          storeUpdatedAt: new Date(),
          raw: {
            screenshots: Array.from({ length: 8 }, (_, i) => `s${i}.png`),
            pageExtract: {
              previewVideoUrls: ['https://video.example.com/preview-1.mp4'],
              appEvents: [
                {
                  appEventId: '6822418007',
                  title: 'Habit Streak Challenge',
                  kind: 'SPECIAL EVENT',
                  badge: 'happening',
                  startsAt: null,
                  endsAt: null,
                },
                {
                  appEventId: '6822418008',
                  title: 'Habit Streak Weekend',
                  kind: 'SPECIAL EVENT',
                  badge: null,
                  startsAt: '2026-07-03T00:00:00.000Z',
                  endsAt: '2026-07-05T00:00:00.000Z',
                },
              ],
              featuredStories: [],
              editorsChoice: null,
              accessibilityStatement:
                'The developer has not yet indicated which accessibility features this app supports. Learn More',
            },
          },
          capturedAt: D0,
        },
        {
          appId: app.id,
          title: 'Stale Extract',
          description: 'Build better habits every single day.',
          ratingAvg: 4.6,
          ratingCount: 5000,
          storeUpdatedAt: new Date(),
          raw: {
            screenshots: Array.from({ length: 8 }, (_, i) => `s${i}.png`),
          },
          capturedAt: new Date(D0.getTime() + 86_400_000),
        },
        {
          appId: app.id,
          country: 'de',
          title: 'Stale Extract',
          description: 'Build better habits every single day.',
          ratingAvg: 4.6,
          ratingCount: 5000,
          storeUpdatedAt: new Date(),
          raw: {
            screenshots: Array.from({ length: 8 }, (_, i) => `s${i}.png`),
            pageExtract: {
              previewVideoUrls: [],
              appEvents: [
                {
                  appEventId: 'foreign-event',
                  title: 'German sale',
                  kind: null,
                  badge: null,
                  startsAt: null,
                  endsAt: null,
                },
              ],
              featuredStories: [
                {
                  storyId: 'story-foreign',
                  heading: 'TODAY',
                  title: 'A foreign feature',
                },
              ],
              editorsChoice: { showsBadge: true, notes: null },
              accessibilityStatement: 'VoiceOver labels on every screen.',
            },
          },
          capturedAt: new Date(D0.getTime() + 2 * 86_400_000),
        },
      ],
    });

    const result = (await api.get(`/apps/${app.id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(result.readiness?.extractAsOf).toBe(D0.toISOString().slice(0, 10));
    expect(result.readiness?.items.map((item) => item.status)).toEqual([
      'unmeasurable',
      'pass',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'pass',
      'pass',
      'unmeasurable',
      'pass',
    ]);
    expect(
      result.readiness?.items.find((item) => item.id === 'in-app-events')
        ?.detail,
    ).toBe('The store page lists 1 in-app event.');
    expect(result.readiness?.editorial).toEqual({
      stories: 0,
      editorsChoiceBadge: false,
    });
  });

  it('leaves every readiness row unmeasurable for an app without snapshots', async () => {
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '9234567890',
        country: 'us',
        name: 'Never Captured',
      },
    });

    const result = (await api.get(`/apps/${app.id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(result.readiness?.items.map((item) => item.status)).toEqual([
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
    ]);
    expect(result.readiness?.editorial).toBeNull();
    expect(result.readiness?.extractAsOf).toBeNull();
  });

  it('leaves every readiness row unmeasurable when no snapshot carries an extract', async () => {
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '8234567890',
        country: 'us',
        name: 'No Extract At All',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: app.id,
        title: 'No Extract At All',
        description: 'Build better habits every single day.',
        raw: {
          screenshots: Array.from({ length: 8 }, (_, i) => `s${i}.png`),
        },
        capturedAt: D0,
      },
    });

    const result = (await api.get(`/apps/${app.id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(result.readiness?.items.map((item) => item.status)).toEqual([
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'unmeasurable',
      'pass',
    ]);
    expect(result.readiness?.editorial).toBeNull();
    expect(result.readiness?.extractAsOf).toBeNull();
  });

  it('omits readiness for a Google Play app', async () => {
    const gplay = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.readiness',
        country: 'us',
        name: 'Play Readiness',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: gplay.id,
        title: 'Play Readiness',
        summary: 'Track daily habits and reach your goals',
        description: 'Build better habits every single day.',
        raw: { screenshots: Array.from({ length: 8 }, (_, i) => `p${i}.png`) },
        capturedAt: D0,
      },
    });

    const result = (await api.get(`/apps/${gplay.id}/audit`).expect(200))
      .body as AppAuditResult;

    expect(result.readiness).toBeUndefined();
  });

  it('runs the AI audit, caches it, and raises the overall', async () => {
    const id = await seed();

    const before = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;
    expect(factor(before, 'icon')?.needsInput).toBe(true);

    const after = (await api.post(`/apps/${id}/audit/ai`).expect(201))
      .body as AppAuditResult;

    expect(factor(after, 'previewVideo')?.availability).toBe('measured');
    expect(factor(after, 'icon')?.score).toBe(10);
    expect((after.overall as number) > (before.overall as number)).toBe(true);
    expect(after.ai.model).toBe('gpt-4o');
    expect(after.ai.provider).toBe('openai');
    expect(after.ai.generatedAt).not.toBeNull();
    expect(after.creative?.screenshots).toHaveLength(6);
    expect(after.creative?.screenshots[0].keywordHits).toContain(
      'habit tracker',
    );
    expect(after.creative?.stale).toBe(false);
    expect(
      factor(after, 'screenshots')?.checks.find(
        (item) => item.id === 'screenshots-caption-keywords',
      )?.score,
    ).not.toBeNull();

    const reloaded = (await api.get(`/apps/${id}/audit`).expect(200))
      .body as AppAuditResult;
    expect(factor(reloaded, 'icon')?.score).toBe(10);
    expect(reloaded.ai.generatedAt).not.toBeNull();
    expect(reloaded.creative?.screenshots).toHaveLength(6);
  });

  it('records the audit score of the day the legacy run completes', async () => {
    const id = await seed();

    await api.post(`/apps/${id}/audit/ai`).expect(201);

    const rows = await prisma.auditScore.findMany({ where: { appId: id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].rubricVersion).toBe('v4');
  });

  it('returns 404 when running the AI audit for an unknown app', async () => {
    await api.post('/apps/missing/audit/ai').expect(404);
  });

  it('returns 404 for an unknown app', async () => {
    await api.get('/apps/missing/audit').expect(404);
  });

  it('audits a Google Play app without subtitle or keyword-field factors', async () => {
    const gplay = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.app',
        country: 'us',
        name: 'Play App',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: gplay.id,
        title: 'Play App',
        summary: 'Track daily habits and reach your goals',
        description:
          'Build better habits every single day.\n- Loved by 1 million users. Download now to start today.',
        ratingAvg: 4.4,
        ratingCount: 3000,
        installs: 500000n,
        raw: {
          genreId: 'TOOLS',
          headerImage: 'https://play-lh.googleusercontent.com/header',
          video: 'https://play.google.com/video/x',
          screenshots: Array.from({ length: 24 }, (_, i) => `p${i}.png`),
        },
        capturedAt: D0,
      },
    });

    const response = await api.get(`/apps/${gplay.id}/audit`).expect(200);
    const result = response.body as AppAuditResult;

    expect(result.store).toBe('GOOGLE_PLAY');
    expect(factor(result, 'subtitle')).toBeUndefined();
    expect(factor(result, 'keywordField')).toBeUndefined();
    expect(factor(result, 'description')?.weight).toBe(15);
    expect(result.totalWeight).toBe(105);

    const shortDescription = factor(result, 'shortDescription');
    expect(shortDescription?.weight).toBe(15);
    expect(shortDescription?.score).not.toBeNull();
    expect(factor(result, 'screenshots')?.label).toBe(
      'Screenshots and feature graphic',
    );
    const screenshots = factor(result, 'screenshots')?.checks.find(
      (item) => item.id === 'screenshots-count',
    );
    expect(screenshots?.score).toBe(10);
    expect(screenshots?.detail).toContain('across device types');
    expect(
      factor(result, 'previewVideo')?.checks.map((item) => item.id),
    ).toEqual(['preview-video-present']);
  });

  it('snapshots one audit score row per primary app, skipping competitors', async () => {
    const id = await seed();
    await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '9876543210',
        country: 'us',
        name: 'Rival',
        isCompetitor: true,
        primaryAppId: id,
      },
    });

    const saved = await asWorkspace(app, () =>
      app.get(AuditService).snapshotAll(),
    );

    expect(saved).toBe(1);
    const rows = await prisma.auditScore.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].appId).toBe(id);
    expect(rows[0].coveredWeight).toBeGreaterThan(0);
    expect(rows[0].totalWeight).toBe(110);
    expect(Array.isArray(rows[0].factors)).toBe(true);
    expect(rows[0].rubricVersion).toBe('v4');
    expect(rows[0].confidence).toBeGreaterThan(0);
  });

  it('upserts the same day idempotently', async () => {
    const id = await seed();

    await asWorkspace(app, () => app.get(AuditService).snapshotAll());
    await asWorkspace(app, () => app.get(AuditService).snapshotAll());

    const rows = await prisma.auditScore.findMany({ where: { appId: id } });
    expect(rows).toHaveLength(1);
  });

  const seedScore = (
    appId: string,
    date: string,
    overall: number | null,
  ): Promise<unknown> =>
    prisma.auditScore.create({
      data: {
        appId,
        date: new Date(date),
        overall,
        coveredWeight: 80,
        totalWeight: 110,
        factors: [{ id: 'title', score: overall, weight: 20 }],
      },
    });

  it('returns an empty history for an app with no snapshots', async () => {
    const id = await seed();

    const response = await api.get(`/apps/${id}/audit/history`).expect(200);

    expect(response.body).toEqual({ points: [] });
  });

  it('windows the history and serializes null overall points', async () => {
    const id = await seed();
    await seedScore(id, '2026-06-01', 70);
    await seedScore(id, '2026-06-15', null);
    await seedScore(id, '2026-07-01', 76);

    const response = await api
      .get(`/apps/${id}/audit/history`)
      .query({ from: '2026-06-10', to: '2026-07-05' })
      .expect(200);
    const body = response.body as AuditHistory;

    expect(body.points.map((point) => point.date)).toEqual([
      '2026-06-15',
      '2026-07-01',
    ]);
    expect(body.points[0].overall).toBeNull();
    expect(body.points[0].coveredWeight).toBe(80);
    expect(body.points[1].overall).toBe(76);
  });

  it('normalizes timestamped bounds to the UTC day so boundary points are kept', async () => {
    const id = await seed();
    await seedScore(id, '2026-06-15', 72);

    const response = await api
      .get(`/apps/${id}/audit/history`)
      .query({
        from: '2026-06-15T18:00:00.000Z',
        to: '2026-06-15T06:00:00.000Z',
      })
      .expect(200);
    const body = response.body as AuditHistory;

    expect(body.points.map((point) => point.date)).toEqual(['2026-06-15']);
  });

  it.each([
    ['a start that is not on the calendar', { from: '2026-09-31' }],
    ['an end before the start', { from: '2026-09-15', to: '2026-09-01' }],
  ])('refuses a history window with %s', async (_case, query) => {
    const id = await seed();

    await api.get(`/apps/${id}/audit/history`).query(query).expect(400);
  });

  it('returns 404 history for an unknown app', async () => {
    await api.get('/apps/missing/audit/history').expect(404);
  });

  describe('caption keywords from read screenshot text', () => {
    const seedRows = async (id: string, status: string) => {
      const snapshot = await prisma.appSnapshot.findFirstOrThrow({
        where: { appId: id },
        orderBy: { capturedAt: 'desc' },
      });
      const asset = (position: number) =>
        `https://is1-ssl.mzstatic.com/image/thumb/p/${position}.jpg`;
      await prisma.snapshotScreenshot.createMany({
        data: ['Habit tracker streaks', 'Build one habit'].map(
          (caption, index) => ({
            snapshotId: snapshot.id,
            workspaceId: DEFAULT_WORKSPACE_ID,
            position: index + 1,
            url: `${asset(index + 1)}/392x696bb.jpg`,
            assetKey: asset(index + 1),
            status,
            caption: status === 'read' ? caption : null,
          }),
        ),
      });
    };

    const captionCheck = (result: AppAuditResult) =>
      factor(result, 'screenshots')?.checks.find(
        (item) => item.id === 'screenshots-caption-keywords',
      );

    it('answers from the read captions without an analysis', async () => {
      const id = await seed();
      await seedRows(id, 'read');

      const result = (await api.get(`/apps/${id}/audit`).expect(200))
        .body as AppAuditResult;

      expect(captionCheck(result)?.score).not.toBeNull();
      expect(captionCheck(result)?.status).not.toBe('unanswered');
    });

    it('stays unanswered, asking for the analysis, while the captions are pending', async () => {
      const id = await seed();
      await seedRows(id, 'pending');

      const result = (await api.get(`/apps/${id}/audit`).expect(200))
        .body as AppAuditResult;

      expect(captionCheck(result)?.score).toBeNull();
      expect(captionCheck(result)?.status).toBe('unanswered');
      expect(captionCheck(result)?.unlock?.kind).toBe('ai-analysis');
    });

    it('reads the captions of the home listing only', async () => {
      const id = await seed();
      await seedRows(id, 'pending');
      const home = await prisma.appSnapshot.findFirstOrThrow({
        where: { appId: id },
        orderBy: { capturedAt: 'desc' },
      });
      await prisma.appSnapshot.create({
        data: {
          appId: id,
          country: 'de',
          title: home.title,
          description: home.description,
          raw: {},
          capturedAt: new Date(home.capturedAt.getTime() + 60_000),
          screenshots: {
            create: {
              workspaceId: DEFAULT_WORKSPACE_ID,
              position: 1,
              url: 'https://is1-ssl.mzstatic.com/image/thumb/p/9.jpg/392x696bb.jpg',
              assetKey: 'https://is1-ssl.mzstatic.com/image/thumb/p/9.jpg',
              status: 'read',
              caption: 'Habit tracker streaks',
            },
          },
        },
      });

      const result = (await api.get(`/apps/${id}/audit`).expect(200))
        .body as AppAuditResult;

      expect(captionCheck(result)?.status).toBe('unanswered');
    });
  });
});

describe('AuditController without an AI key (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_CLIENT_RESOLVER)
      .useValue(() => null)
      .compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await settleBootRegistration(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    api = await ownerAgent(app);
  });

  afterAll(async () => {
    await obliterateQueues(app);
    await app.close();
  });

  it('reports the audit unconfigured and 409s the run endpoint', async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '5555555555',
        country: 'us',
        name: 'No Key App',
      },
    });

    const audit = (await api.get(`/apps/${created.id}/audit`).expect(200))
      .body as AppAuditResult;
    expect(audit.ai.configured).toBe(false);
    expect(audit.ai.model).toBeNull();
    expect(audit.ai.provider).toBeNull();

    await api.post(`/apps/${created.id}/audit/ai`).expect(409);
  });
});
