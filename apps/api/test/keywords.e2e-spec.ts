import { execSync } from 'child_process';
import { join } from 'path';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import {
  ApiErrorEnvelope,
  AppDetail,
  DailyBudget,
  KEYWORD_FIELD_CHAR_LIMIT,
  KeywordFieldResult,
  KeywordFieldSummary,
  KeywordSuggestion,
  QUERY_BOUNDS,
  SpiderEnqueueResult,
  SUGGEST_REACH_STATUSES,
  SpiderStatus,
  TrackedKeywordItem,
  utcDayOf,
} from '@asobeast/shared';
import { Queue } from 'bullmq';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  firstRunCheckJobId,
  JOBS,
  QUEUES,
  utcDateKey,
} from '../src/jobs/jobs.types';
import { asWorkspace } from './helpers/tenancy';
import { StoreRequestError } from '../src/store-providers/errors';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { obliterateQueues, pauseQueues } from './obliterate-queues';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { seasonalSuggestions } from '../src/keywords/seasonal-suggestions';
import { SpiderService } from '../src/keywords/spider.service';
import { RankingsService } from '../src/rankings/rankings.service';
import { ScoringService } from '../src/scoring/scoring.service';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import {
  NormalizedApp,
  SearchItem,
  StoreProvider,
} from '../src/store-providers/types';

const FIXTURE: NormalizedApp = {
  store: Store.APP_STORE,
  storeAppId: '1234567890',
  title: 'Habit Tracker',
  subtitle: 'Daily streak counter',
  summary: 'A markdown journal',
  description: 'Fixture description',
  raw: { source: 'fixture', artistId: 284882218 },
  searchable: true,
};

const APP_STORE_URL = 'https://apps.apple.com/us/app/fixture/id1234567890';

const PLAY_SERP = [
  {
    storeAppId: 'com.example.game',
    title: 'Idle Tower Defense',
    developer: 'Fixture Studio',
    ratingAvg: 4.5,
  },
  { storeAppId: 'com.other.game', title: 'Rival Tower', developer: 'Rival' },
];

class FakeRegistry {
  suggestCalls: Array<{ term: string; country: string | undefined }> = [];
  failingTerms: (term: string) => boolean = () => false;
  answers: Record<string, string[]> = {};
  appStoreSearch: SearchItem[] = [];

  get(store: Store): StoreProvider {
    return {
      store,
      getApp: () => Promise.resolve(FIXTURE),
      search: () =>
        Promise.resolve(
          store === Store.GOOGLE_PLAY ? PLAY_SERP : this.appStoreSearch,
        ),
      suggest: (term: string, country?: string) => {
        this.suggestCalls.push({ term, country });
        if (this.failingTerms(term)) {
          return Promise.reject(
            new StoreRequestError(store, 'suggest', 'timeout'),
          );
        }
        const answer = this.answers[term];
        if (answer) {
          return Promise.resolve(answer.map((hint) => ({ term: hint })));
        }
        return Promise.resolve([
          { term: 'productivity', priority: 6000 },
          { term: 'habit tracker app', priority: 8000 },
          { term: 'habit', priority: 9000 },
        ]);
      },
      similar: () =>
        Promise.resolve([
          { storeAppId: '1', title: 'Streak Master Planner' },
          { storeAppId: '2', title: 'Daily Planner Pro' },
        ]),
      developerApps: (devId: string) =>
        Promise.resolve(
          devId === '284882218'
            ? [
                { storeAppId: '7', title: 'Focus Timer Studio' },
                { storeAppId: '8', title: 'Sleep Timer Studio' },
              ]
            : [],
        ),
    };
  }
}

describe('KeywordsController (e2e)', () => {
  const registry = new FakeRegistry();
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;

  const importApp = async (): Promise<string> => {
    const response = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);
    return (response.body as AppDetail).id;
  };

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(registry)
      .compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await pauseQueues(app);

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

  it('auto tracks title and subtitle keywords but not description', async () => {
    const id = await importApp();

    const response = await api.get(`/apps/${id}/keywords`).expect(200);
    const items = response.body as TrackedKeywordItem[];

    const bySource = (source: string) =>
      items.filter((item) => item.source === source).map((item) => item.text);

    expect(bySource('TITLE')).toContain('habit');
    expect(bySource('SUBTITLE')).toContain('streak');
    expect(items.some((item) => item.source === 'DESCRIPTION')).toBe(false);
    for (const item of items) {
      expect(item.latestPosition).toBeNull();
      expect(item.latestDepth).toBeNull();
      expect(item.opportunity).toBeNull();
    }
  });

  it('adds, toggles and removes manual keywords', async () => {
    const id = await importApp();

    const added = await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['Habit Builder', 'streak counter'] })
      .expect(201);
    const manual = (added.body as TrackedKeywordItem[]).find(
      (item) => item.text === 'habit builder',
    );
    expect(manual).toBeDefined();
    expect(manual?.source).toBe('MANUAL');
    for (const item of added.body as TrackedKeywordItem[]) {
      expect(item.tags).toEqual([]);
      expect(item.note).toBeNull();
    }

    await api
      .patch(`/apps/${id}/keywords/${manual?.keywordId}`)
      .send({ active: false })
      .expect(200);

    const afterToggle = await api.get(`/apps/${id}/keywords`).expect(200);
    expect(
      (afterToggle.body as TrackedKeywordItem[]).find(
        (item) => item.keywordId === manual?.keywordId,
      )?.active,
    ).toBe(false);

    const relevanceResponse = await api
      .patch(`/apps/${id}/keywords/${manual?.keywordId}`)
      .send({ relevance: 95 })
      .expect(200);
    expect((relevanceResponse.body as TrackedKeywordItem).relevance).toBe(95);

    await api
      .patch(`/apps/${id}/keywords/${manual?.keywordId}`)
      .send({ relevance: 150 })
      .expect(400);

    await api.delete(`/apps/${id}/keywords/${manual?.keywordId}`).expect(204);

    const afterDelete = await api.get(`/apps/${id}/keywords`).expect(200);
    expect(
      (afterDelete.body as TrackedKeywordItem[]).some(
        (item) => item.keywordId === manual?.keywordId,
      ),
    ).toBe(false);
    expect(
      await prisma.keyword.count({ where: { text: 'habit builder' } }),
    ).toBe(1);
  });

  it('tracks keywords per market under a single app', async () => {
    const id = await importApp();

    const added = await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['aplikacja treningowa'], country: 'pl' })
      .expect(201);
    const pl = (added.body as TrackedKeywordItem[]).find(
      (item) => item.text === 'aplikacja treningowa',
    );
    expect(pl?.country).toBe('pl');

    const plOnly = await api
      .get(`/apps/${id}/keywords`)
      .query({ country: 'pl' })
      .expect(200);
    const plItems = plOnly.body as TrackedKeywordItem[];
    expect(plItems).toHaveLength(1);
    expect(plItems[0].country).toBe('pl');

    const usOnly = await api
      .get(`/apps/${id}/keywords`)
      .query({ country: 'us' })
      .expect(200);
    const usItems = usOnly.body as TrackedKeywordItem[];
    expect(usItems.length).toBeGreaterThan(0);
    expect(usItems.every((item) => item.country === 'us')).toBe(true);

    const countries = await api
      .get(`/apps/${id}/keyword-countries`)
      .expect(200);
    const summary = countries.body as {
      country: string;
      keywordCount: number;
    }[];
    expect(summary[0].country).toBe('us');
    expect(summary.find((row) => row.country === 'pl')?.keywordCount).toBe(1);

    expect(
      await prisma.keyword.count({
        where: { text: 'aplikacja treningowa', country: 'pl' },
      }),
    ).toBe(1);
  });

  describe('first position checks', () => {
    const checkedJobIds = async (): Promise<string[]> => {
      const queue = app.get<Queue>(getQueueToken(QUEUES.APP_STORE), {
        strict: false,
      });
      const jobs = await queue.getJobs([
        'wait',
        'paused',
        'delayed',
        'prioritized',
      ]);
      return jobs
        .filter((job) => job.name === JOBS.CHECK_KEYWORD)
        .map((job) => job.id ?? '')
        .sort();
    };

    const firstRunIds = (appId: string, keywordIds: string[]): string[] =>
      keywordIds
        .map((keywordId) => firstRunCheckJobId(appId, keywordId, utcDateKey()))
        .sort();

    const importAndClear = async (): Promise<string> => {
      const id = await importApp();
      await obliterateQueues(app);
      await pauseQueues(app);
      return id;
    };

    const add = async (
      id: string,
      keywords: string[],
      country?: string,
    ): Promise<TrackedKeywordItem[]> =>
      (
        await api
          .post(`/apps/${id}/keywords`)
          .send({ keywords, ...(country ? { country } : {}) })
          .expect(201)
      ).body as TrackedKeywordItem[];

    const idsOf = (items: TrackedKeywordItem[], texts: string[]): string[] =>
      texts.map(
        (text) => items.find((item) => item.text === text)?.keywordId ?? '',
      );

    it('checks the position of a keyword right after it is added', async () => {
      const id = await importAndClear();

      const added = await add(id, ['deep focus', 'exam timer']);

      const expected = firstRunIds(
        id,
        idsOf(added, ['deep focus', 'exam timer']),
      );
      expect(await checkedJobIds()).toEqual(expected);

      await add(id, ['deep focus', 'exam timer']);
      expect(await checkedJobIds()).toEqual(expected);

      const polish = await add(id, ['aplikacja'], 'pl');
      expect(await checkedJobIds()).toEqual(
        [...expected, ...firstRunIds(id, idsOf(polish, ['aplikacja']))].sort(),
      );
    });

    it('queues the first check ahead of the first score', async () => {
      const id = await importAndClear();
      const [keywordId] = idsOf(await add(id, ['deep focus']), ['deep focus']);
      const queue = app.get<Queue>(getQueueToken(QUEUES.APP_STORE), {
        strict: false,
      });

      const waiting = await queue.getJobs(
        ['wait', 'paused', 'prioritized'],
        0,
        -1,
        true,
      );

      const check = waiting.findIndex(
        (job) => job.id === firstRunCheckJobId(id, keywordId, utcDateKey()),
      );
      const score = waiting.findIndex(
        (job) =>
          job.name === JOBS.SCORE_KEYWORD &&
          (job.data as { keywordId: string }).keywordId === keywordId,
      );
      expect(check).toBeGreaterThanOrEqual(0);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(check).toBeLessThan(score);
    });

    it('checks the first position of every phrase a keyword field save starts tracking', async () => {
      const id = await importAndClear();

      const saved = (
        await api
          .put(`/apps/${id}/keyword-field`)
          .send({ text: 'deep focus,exam timer,habit' })
          .expect(200)
      ).body as KeywordFieldResult;

      const [focus, timer] = ['deep focus', 'exam timer'].map(
        (text) =>
          saved.tracked.find((item) => item.text === text)?.keywordId ?? '',
      );
      expect(await checkedJobIds()).toEqual(firstRunIds(id, [focus, timer]));
    });

    it('checks nothing for a keyword the app already tracks', async () => {
      const id = await importAndClear();

      await add(id, ['habit']);

      expect(await checkedJobIds()).toEqual([]);
    });

    it('checks a paused keyword again once it is resumed', async () => {
      const id = await importAndClear();
      const [paused] = idsOf(await add(id, ['deep focus']), ['deep focus']);
      await api
        .patch(`/apps/${id}/keywords/${paused}`)
        .send({ active: false })
        .expect(200);
      await obliterateQueues(app);
      await pauseQueues(app);

      await api
        .patch(`/apps/${id}/keywords/${paused}`)
        .send({ active: true })
        .expect(200);

      expect(await checkedJobIds()).toEqual(firstRunIds(id, [paused]));
    });

    it('checks nothing when an active keyword is edited', async () => {
      const id = await importAndClear();
      const [keywordId] = idsOf(await add(id, ['deep focus']), ['deep focus']);
      await obliterateQueues(app);
      await pauseQueues(app);

      await api
        .patch(`/apps/${id}/keywords/${keywordId}`)
        .send({ active: true, note: 'kept' })
        .expect(200);

      expect(await checkedJobIds()).toEqual([]);
    });

    it('checks a paused keyword again once it is added back', async () => {
      const id = await importAndClear();
      const [paused] = idsOf(await add(id, ['deep focus']), ['deep focus']);
      await api
        .patch(`/apps/${id}/keywords/${paused}`)
        .send({ active: false })
        .expect(200);
      await obliterateQueues(app);
      await pauseQueues(app);

      await add(id, ['deep focus']);

      expect(await checkedJobIds()).toEqual(firstRunIds(id, [paused]));
    });
  });

  it('adds no keyword searches to the budget when a competitor is refreshed', async () => {
    const id = await importApp();
    const before = (await api.get('/jobs/budget').expect(200))
      .body as DailyBudget;

    const competitor = await prisma.app.create({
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
    await api.post(`/apps/${competitor.id}/refresh`).expect(200);

    const after = (await api.get('/jobs/budget').expect(200))
      .body as DailyBudget;
    expect(after.keywords).toBe(before.keywords);
    expect(
      await prisma.trackedKeyword.count({ where: { appId: competitor.id } }),
    ).toBe(0);
  });

  it('refuses a bulk add larger than one request may carry', async () => {
    const id = await importApp();

    await api
      .post(`/apps/${id}/keywords`)
      .send({
        keywords: Array.from({ length: 5_000 }, (_, index) => `kw${index}`),
      })
      .expect(400);

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    expect(items.some((item) => item.text.startsWith('kw'))).toBe(false);
  });

  it('refuses a keyword phrase longer than a store search box accepts', async () => {
    const id = await importApp();

    await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['b'.repeat(10_000)] })
      .expect(400);

    expect(
      await prisma.keyword.count({ where: { text: 'b'.repeat(10_000) } }),
    ).toBe(0);
  });

  it('refuses a keyword field longer than the endpoint accepts', async () => {
    const id = await importApp();

    await api
      .put(`/apps/${id}/keyword-field`)
      .send({
        text: Array.from({ length: 5_000 }, (_, index) => `kw${index}`).join(
          ',',
        ),
      })
      .expect(400);

    expect(
      await prisma.trackedKeyword.count({ where: { source: 'KEYWORD_FIELD' } }),
    ).toBe(0);
  });

  it.each([
    [
      'chinese and japanese',
      '写真，加工、動画，編集，保存，共有，日記',
      ['写真', '加工', '動画', '編集', '保存', '共有', '日記'],
    ],
    ['arabic', 'صور،فيديو،تعديل', ['صور', 'فيديو', 'تعديل']],
  ])(
    'stores a keyword field written with %s commas as separate keywords',
    async (_, text, phrases) => {
      const id = await importApp();

      const response = await api
        .put(`/apps/${id}/keyword-field`)
        .send({ text })
        .expect(200);

      const saved = response.body as KeywordFieldResult;
      expect(saved.phrases).toEqual(phrases);
      expect(saved.tracked.map((item) => item.text)).toEqual(phrases);
      expect(saved.charactersUsed).toBe([...text].length);
    },
  );

  it('refuses a keyword field phrase no store search box would accept', async () => {
    const id = await importApp();

    await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: `habit,${'b'.repeat(500)}` })
      .expect(400);

    expect(
      await prisma.trackedKeyword.count({ where: { source: 'KEYWORD_FIELD' } }),
    ).toBe(0);
  });

  it('refuses a keyword field one character over the limit and keeps the stored one', async () => {
    const id = await importApp();
    await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: 'habit' })
      .expect(200);
    const text = Array.from(
      { length: 17 },
      (_, index) => `kw${String(index).padStart(3, '0')}`,
    ).join(',');
    expect(text).toHaveLength(KEYWORD_FIELD_CHAR_LIMIT + 1);

    const response = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text })
      .expect(400);

    expect((response.body as ApiErrorEnvelope).message).toBe(
      `Keyword field exceeds ${KEYWORD_FIELD_CHAR_LIMIT} characters`,
    );
    const stored = await api.get(`/apps/${id}/keyword-field`).expect(200);
    expect(
      (stored.body as KeywordFieldResult).tracked.map((item) => item.text),
    ).toEqual(['habit']);
    expect(
      await prisma.keyword.count({ where: { text: { startsWith: 'kw' } } }),
    ).toBe(0);
  });

  it.each([
    [
      'polish',
      'geoguessr,geoguess,zgadywanka,stolice,miasto,lokalizacja,państwo,podróże,zabytki,odkrywca,kontynenty',
      100,
    ],
    [
      'turkish',
      'trivia,guess,country,geoguessr,geo,harita,dünya,ülke,şehir,tahmin,başkent,konum,seyahat,kaşif,bilgi',
      99,
    ],
  ])(
    'saves a %s keyword field that App Store Connect accepts',
    async (_language, text, characters) => {
      const id = await importApp();

      const response = await api
        .put(`/apps/${id}/keyword-field`)
        .send({ text })
        .expect(200);
      const body = response.body as KeywordFieldResult;

      expect(body.charactersUsed).toBe(characters);
      expect(body.charactersLimit).toBe(KEYWORD_FIELD_CHAR_LIMIT);
      expect(body.tracked.map((item) => item.text)).toEqual(text.split(','));
    },
  );

  it('holds an accented keyword field to exactly 100 characters', async () => {
    const id = await importApp();

    const atLimit = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: `${'ą'.repeat(49)},${'ę'.repeat(50)}` })
      .expect(200);
    expect((atLimit.body as KeywordFieldResult).charactersUsed).toBe(
      KEYWORD_FIELD_CHAR_LIMIT,
    );

    const response = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: `${'ą'.repeat(50)},${'ę'.repeat(50)}` })
      .expect(400);
    expect((response.body as ApiErrorEnvelope).message).toBe(
      `Keyword field exceeds ${KEYWORD_FIELD_CHAR_LIMIT} characters`,
    );
  });

  it('counts a stored accented keyword field in characters', async () => {
    const id = await importApp();

    const response = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: 'zażółć,łódź' })
      .expect(200);
    const body = response.body as KeywordFieldResult;

    expect(body.charactersUsed).toBe(11);
    expect(body.charactersLimit).toBe(KEYWORD_FIELD_CHAR_LIMIT);
  });

  it('stores a decomposed keyword field in its precomposed form', async () => {
    const id = await importApp();
    const text = 'zażółć,łódź';
    expect(text.normalize('NFD')).not.toBe(text);

    const response = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: text.normalize('NFD') })
      .expect(200);
    const body = response.body as KeywordFieldResult;

    expect(body.tracked.map((item) => item.text).sort()).toEqual([
      'zażółć',
      'łódź',
    ]);
    expect(body.charactersUsed).toBe(11);
    expect(
      await prisma.keyword.count({
        where: { text: { in: ['zażółć', 'łódź'] } },
      }),
    ).toBe(2);
  });

  it('accepts a keyword field at the limit once spacing, casing and duplicates are removed', async () => {
    const id = await importApp();
    const phrases = [
      'kw00',
      ...Array.from(
        { length: 16 },
        (_, index) => `kw${String(index + 1).padStart(3, '0')}`,
      ),
    ];
    expect(phrases.join(',')).toHaveLength(KEYWORD_FIELD_CHAR_LIMIT);

    const response = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: ` ${phrases.join(' , ').toUpperCase()} ,kw001` })
      .expect(200);
    const body = response.body as KeywordFieldResult;

    expect(body.charactersUsed).toBe(KEYWORD_FIELD_CHAR_LIMIT);
    expect(body.duplicatesRemoved).toBe(1);
    expect(body.tracked.map((item) => item.text).sort()).toEqual(
      [...phrases].sort(),
    );
  });

  it('rejects an invalid market code', async () => {
    const id = await importApp();

    await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['habit'], country: 'deu' })
      .expect(400);
  });

  it('round trips the ios keyword field with character accounting', async () => {
    const id = await importApp();

    const first = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: 'habit,tracker,streak,habit' })
      .expect(200);
    const firstBody = first.body as KeywordFieldResult;

    expect(firstBody.charactersLimit).toBe(100);
    expect(firstBody.duplicatesRemoved).toBe(1);
    expect(firstBody.charactersUsed).toBe('habit,tracker,streak'.length);
    expect(firstBody.phrases).toEqual(['habit', 'tracker', 'streak']);
    expect(firstBody.tracked.map((item) => item.text).sort()).toEqual([
      'habit',
      'streak',
      'tracker',
    ]);
    for (const item of firstBody.tracked) {
      expect(item.source).toBe('KEYWORD_FIELD');
      expect(item.active).toBe(true);
      expect(item).toHaveProperty('volume');
      expect(item).toHaveProperty('relevance');
      expect(item).toHaveProperty('bucket');
    }

    const second = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: 'habit,goals' })
      .expect(200);
    const secondBody = second.body as KeywordFieldResult;

    expect(secondBody.tracked.map((item) => item.text).sort()).toEqual([
      'goals',
      'habit',
    ]);

    const dropped = await prisma.trackedKeyword.findMany({
      where: { appId: id, keyword: { text: { in: ['streak', 'tracker'] } } },
      orderBy: { keyword: { text: 'asc' } },
      select: {
        source: true,
        active: true,
        keyword: { select: { text: true } },
      },
    });
    expect(dropped).toEqual([
      { source: 'SUBTITLE', active: true, keyword: { text: 'streak' } },
      { source: 'TITLE', active: true, keyword: { text: 'tracker' } },
    ]);
    await expect(
      prisma.keywordField.findMany({
        where: { appId: id },
        select: { phrases: true },
      }),
    ).resolves.toEqual([{ phrases: ['habit', 'goals'] }]);
  });

  const putKeywordField = (id: string, text: string) =>
    api.put(`/apps/${id}/keyword-field`).send({ text }).expect(200);

  const trackedItem = async (id: string, text: string) =>
    (
      (await api.get(`/apps/${id}/keywords`).expect(200))
        .body as TrackedKeywordItem[]
    ).find((item) => item.text === text);

  const fieldTexts = async (id: string) =>
    (
      (await api.get(`/apps/${id}/keyword-field`).expect(200))
        .body as KeywordFieldResult
    ).tracked.map((item) => item.text);

  it('keeps a title keyword tracked after a keyword field save leaves it out', async () => {
    const id = await importApp();
    await putKeywordField(id, 'habit,goals');
    expect(await trackedItem(id, 'habit')).toMatchObject({
      active: true,
      source: 'KEYWORD_FIELD',
    });

    await putKeywordField(id, 'goals');

    expect(await fieldTexts(id)).toEqual(['goals']);
    expect(await trackedItem(id, 'habit')).toMatchObject({
      active: true,
      source: 'TITLE',
    });
  });

  it('keeps a phrase added manually after the keyword field dropped it', async () => {
    const id = await importApp();
    await putKeywordField(id, 'goals,focus');
    await putKeywordField(id, 'focus');

    await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['goals'] })
      .expect(201);

    expect(await fieldTexts(id)).toEqual(['focus']);
    await putKeywordField(id, 'deep work');
    expect(await trackedItem(id, 'goals')).toMatchObject({
      active: true,
      source: 'MANUAL',
    });
  });

  it('keeps a dropped phrase reactivated by hand out of the keyword field', async () => {
    const id = await importApp();
    await putKeywordField(id, 'goals,focus');
    await putKeywordField(id, 'focus');
    const goals = await trackedItem(id, 'goals');

    await api
      .patch(`/apps/${id}/keywords/${goals?.keywordId}`)
      .send({ active: true })
      .expect(200);

    expect(await fieldTexts(id)).toEqual(['focus']);
    await putKeywordField(id, 'deep work');
    expect(await trackedItem(id, 'goals')).toMatchObject({
      active: true,
      source: 'MANUAL',
    });
  });

  it('keeps a keyword field phrase tracked once a refreshed title contains it', async () => {
    const id = await importApp();
    await prisma.trackedKeyword.deleteMany({
      where: { appId: id, keyword: { text: 'habit' } },
    });
    await putKeywordField(id, 'habit,goals');

    await api.post(`/apps/${id}/refresh`).expect(200);
    await putKeywordField(id, 'goals');

    expect(await trackedItem(id, 'habit')).toMatchObject({
      active: true,
      source: 'TITLE',
    });
  });

  it('reads back the stored ios keyword field with the same accounting', async () => {
    const id = await importApp();

    const written = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: 'habit,tracker,streak,habit' })
      .expect(200);
    const writtenBody = written.body as KeywordFieldResult;

    const read = await api.get(`/apps/${id}/keyword-field`).expect(200);
    const readBody = read.body as KeywordFieldResult;

    expect(readBody.tracked.map((item) => item.text).sort()).toEqual([
      'habit',
      'streak',
      'tracker',
    ]);
    expect(readBody.charactersUsed).toBe(writtenBody.charactersUsed);
    expect(readBody.charactersLimit).toBe(writtenBody.charactersLimit);
    expect(readBody.duplicatesRemoved).toBe(0);
    expect(readBody.tracked.every((item) => item.active)).toBe(true);

    await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: 'habit' })
      .expect(200);

    const afterShrink = await api.get(`/apps/${id}/keyword-field`).expect(200);
    const shrunk = afterShrink.body as KeywordFieldResult;

    expect(shrunk.tracked.map((item) => item.text)).toEqual(['habit']);
    expect(shrunk.charactersUsed).toBe('habit'.length);
  });

  it('reads an empty keyword field for an app that never had one', async () => {
    const id = await importApp();

    const response = await api.get(`/apps/${id}/keyword-field`).expect(200);

    expect(response.body as KeywordFieldResult).toEqual({
      tracked: [],
      charactersUsed: 0,
      charactersLimit: 100,
      duplicatesRemoved: 0,
      country: 'us',
      localization: 'en-US',
      phrases: [],
    });
  });

  it('keeps the keyword field of an app whose home country is no storefront', async () => {
    const legacy = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '5550001111',
        country: 'uk',
        name: 'Imported Before Storefronts',
      },
    });
    await prisma.keywordField.create({
      data: {
        appId: legacy.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        localization: 'en-GB',
        phrases: ['habit'],
      },
    });

    const read = await api.get(`/apps/${legacy.id}/keyword-field`).expect(200);
    expect(read.body).toMatchObject({
      country: 'uk',
      localization: 'en-GB',
      phrases: ['habit'],
    });

    const saved = await api
      .put(`/apps/${legacy.id}/keyword-field`)
      .send({ text: 'habit,goals' })
      .expect(200);
    expect(
      (saved.body as KeywordFieldResult).tracked.map(
        (item) => `${item.text}:${item.country}`,
      ),
    ).toEqual(['habit:uk', 'goals:uk']);
    await expect(
      prisma.keywordField.findMany({
        where: { appId: legacy.id },
        select: { localization: true, phrases: true },
      }),
    ).resolves.toEqual([
      { localization: 'en-GB', phrases: ['habit', 'goals'] },
    ]);
  });

  it('refuses to read the keyword field of a google play app', async () => {
    const play = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.game',
        country: 'us',
        name: 'Idle Tower Defense',
      },
    });

    const read = await api.get(`/apps/${play.id}/keyword-field`).expect(400);
    const write = await api
      .put(`/apps/${play.id}/keyword-field`)
      .send({ text: 'tower defense' })
      .expect(400);

    expect((read.body as ApiErrorEnvelope).message).toBe(
      'The keyword field is only available for App Store apps',
    );
    expect((write.body as ApiErrorEnvelope).message).toBe(
      (read.body as ApiErrorEnvelope).message,
    );
  });

  it('carries the play acquisitions of a search term beside a play keyword', async () => {
    const play = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.habits',
        country: 'us',
        name: 'Habits',
      },
    });
    await api
      .post(`/apps/${play.id}/keywords`)
      .send({ keywords: ['habit tracker', 'sleep timer'] })
      .expect(201);
    await prisma.storeConnection.deleteMany({});
    const connection = await prisma.storeConnection.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        issuerId: 'reports@focus-123.iam.gserviceaccount.com',
        keyId: 'a1b2c3d4e5f6',
        keyFingerprint: '0123456789abcdef',
        credentialCiphertext: 'v1.sealed',
        bucket: 'pubsite_prod_rev_1',
      },
    });
    await prisma.storeReportRequest.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        connectionId: connection.id,
        appId: play.id,
        accessType: 'ONGOING',
        remoteId: 'com.example.habits',
      },
    });
    await prisma.storeFunnelSearchTerm.createMany({
      data: [
        ['2026-08-01', 'habit tracker', 900, 50],
        ['2026-09-01', 'Habit Tracker', 520, 31],
      ].map(([month, term, visitors, acquisitions]) => ({
        workspaceId: DEFAULT_WORKSPACE_ID,
        appId: play.id,
        month: new Date(`${month as string}T00:00:00.000Z`),
        term: term as string,
        normalized: 'habit tracker',
        visitors: visitors as number,
        acquisitions: acquisitions as number,
        generation: '1',
      })),
    });
    const native = await importApp();

    const items = (await api.get(`/apps/${play.id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const byText = new Map(items.map((item) => [item.text, item]));

    expect(byText.get('habit tracker')?.playAcquisitions).toEqual({
      month: '2026-09-01',
      visitors: 520,
      acquisitions: 31,
    });
    expect(byText.get('sleep timer')?.playAcquisitions).toBeNull();
    const apple = (await api.get(`/apps/${native}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    expect(apple.length).toBeGreaterThan(0);
    expect(apple.every((item) => !('playAcquisitions' in item))).toBe(true);
    await prisma.storeConnection.deleteMany({});
  });

  it('answers 404 for the keyword field of a missing app', async () => {
    await api.get('/apps/missing-app/keyword-field').expect(404);
  });

  describe('keyword fields per localization', () => {
    const put = (id: string, query: Record<string, string>, text: string) =>
      api.put(`/apps/${id}/keyword-field`).query(query).send({ text });

    const sources = async (id: string, country: string) =>
      Object.fromEntries(
        (
          (await api.get(`/apps/${id}/keywords`).query({ country }).expect(200))
            .body as TrackedKeywordItem[]
        ).map((item) => [item.text, `${item.source}:${item.active}`]),
      );

    it('saves the spanish (mexico) field of the united states beside the english one', async () => {
      const id = await importApp();
      await putKeywordField(id, 'habit,goals');
      const spanish = await put(
        id,
        { localization: 'es-MX' },
        'habito,metas',
      ).expect(200);

      expect(spanish.body).toMatchObject({
        country: 'us',
        localization: 'es-MX',
        phrases: ['habito', 'metas'],
      });
      const english = await api.get(`/apps/${id}/keyword-field`).expect(200);
      expect(english.body).toMatchObject({
        country: 'us',
        localization: 'en-US',
        phrases: ['habit', 'goals'],
      });
      const spanishRead = await api
        .get(`/apps/${id}/keyword-field`)
        .query({ localization: 'es-MX' })
        .expect(200);
      expect(spanishRead.body).toMatchObject({
        country: 'us',
        localization: 'es-MX',
        phrases: ['habito', 'metas'],
      });
      expect(await sources(id, 'us')).toMatchObject({
        habit: 'KEYWORD_FIELD:true',
        goals: 'KEYWORD_FIELD:true',
        habito: 'KEYWORD_FIELD:true',
        metas: 'KEYWORD_FIELD:true',
      });
    });

    it('refuses a localization the storefront does not read', async () => {
      const id = await importApp();
      const response = await put(
        id,
        { localization: 'de' },
        'gewohnheit',
      ).expect(400);
      const { message } = response.body as ApiErrorEnvelope;

      expect(message).toContain('English (U.S.)');
      expect(message).toContain('not German');
    });

    it('refuses a value that is not an app store localization', async () => {
      const id = await importApp();
      await put(id, { localization: 'xx-YY' }, 'habit').expect(400);
      await api
        .get(`/apps/${id}/keyword-field`)
        .query({ localization: 'de-DE' })
        .expect(400);
    });

    it('refuses a country that is not an app store storefront', async () => {
      const id = await importApp();
      await put(id, { country: 'zz' }, 'habit').expect(400);
    });

    it("reads a market's default localization when none is named", async () => {
      const id = await importApp();
      const response = await api
        .get(`/apps/${id}/keyword-field`)
        .query({ country: 'de' })
        .expect(200);

      expect(response.body).toMatchObject({
        country: 'de',
        localization: 'de',
        phrases: [],
      });
    });

    it('tracks the phrases in the market it was saved from only', async () => {
      const id = await importApp();
      await put(id, { country: 'de' }, 'gewohnheit').expect(200);

      expect(await sources(id, 'de')).toEqual({
        gewohnheit: 'KEYWORD_FIELD:true',
      });
      expect(await sources(id, 'at')).toEqual({});
    });

    it('reports a keyword of another market that reads the field as the keyword field', async () => {
      const id = await importApp();
      await put(id, { country: 'de' }, 'gewohnheit').expect(200);
      await api
        .post(`/apps/${id}/keywords`)
        .send({ keywords: ['gewohnheit'], country: 'at' })
        .expect(201);

      expect(await sources(id, 'at')).toEqual({
        gewohnheit: 'KEYWORD_FIELD:true',
      });
    });

    it('stops tracking a removed phrase in every market that reads the localization', async () => {
      const id = await importApp();
      await put(id, { country: 'de' }, 'gewohnheit,ziel').expect(200);
      await put(
        id,
        { country: 'at', localization: 'de' },
        'gewohnheit,ziel',
      ).expect(200);
      await put(id, { country: 'de' }, 'gewohnheit').expect(200);

      expect(await sources(id, 'de')).toEqual({
        gewohnheit: 'KEYWORD_FIELD:true',
        ziel: 'KEYWORD_FIELD:false',
      });
      expect(await sources(id, 'at')).toEqual({
        gewohnheit: 'KEYWORD_FIELD:true',
        ziel: 'KEYWORD_FIELD:false',
      });
    });

    it('keeps a removed phrase another field of the market still holds', async () => {
      const id = await importApp();
      await putKeywordField(id, 'habit');
      await put(id, { localization: 'es-MX' }, 'habit,metas').expect(200);
      await put(id, { localization: 'es-MX' }, 'metas').expect(200);

      expect((await sources(id, 'us')).habit).toBe('KEYWORD_FIELD:true');
    });

    it('keeps a phrase in the field when its keyword is untracked', async () => {
      const id = await importApp();
      await putKeywordField(id, 'habit,goals');
      const habit = await trackedItem(id, 'habit');
      expect(habit).toBeDefined();
      await api.delete(`/apps/${id}/keywords/${habit!.keywordId}`).expect(204);

      const field = (await api.get(`/apps/${id}/keyword-field`).expect(200))
        .body as KeywordFieldResult;
      expect(field.phrases).toEqual(['habit', 'goals']);
      expect(field.tracked.map((item) => item.text)).toEqual(['goals']);
      expect(field.charactersUsed).toBe('habit,goals'.length);
    });

    it('lists the markets that read a field home first, then by code', async () => {
      const id = await importApp();
      await put(id, { country: 'mx' }, 'metas').expect(200);
      await put(id, { country: 'ar', localization: 'es-MX' }, 'metas').expect(
        200,
      );

      const response = await api.get(`/apps/${id}/keyword-fields`).expect(200);
      expect(
        (response.body as KeywordFieldSummary[]).map(({ markets }) => markets),
      ).toEqual([['us', 'ar', 'mx']]);
    });

    it('lists every saved field with the markets of the app that read it', async () => {
      const id = await importApp();
      await putKeywordField(id, 'habit');
      await put(id, { localization: 'es-MX' }, 'habito').expect(200);
      await put(id, { country: 'mx' }, 'metas').expect(200);

      const response = await api.get(`/apps/${id}/keyword-fields`).expect(200);
      expect(
        (response.body as KeywordFieldSummary[]).map(
          ({ localization, phrases, markets }) => ({
            localization,
            phrases,
            markets,
          }),
        ),
      ).toEqual([
        { localization: 'en-US', phrases: ['habit'], markets: ['us'] },
        { localization: 'es-MX', phrases: ['metas'], markets: ['us', 'mx'] },
      ]);
      expect((await sources(id, 'us')).habito).toBe('KEYWORD_FIELD:false');
    });
  });

  it('sorts tracked keywords by serp volatility with nulls last', async () => {
    const id = await importApp();

    const added = await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['stable term', 'churn term', 'unchecked term'] })
      .expect(201);
    const items = added.body as TrackedKeywordItem[];
    const keywordId = (text: string) =>
      items.find((item) => item.text === text)!.keywordId;

    const day = (date: string, kwId: string, storeAppIds: string[]) =>
      storeAppIds.map((storeAppId, index) => ({
        keywordId: kwId,
        date: new Date(date),
        position: index + 1,
        storeAppId,
        title: storeAppId,
      }));

    await prisma.serpEntry.createMany({
      data: [
        ...day('2026-07-07', keywordId('stable term'), ['a', 'b']),
        ...day('2026-07-08', keywordId('stable term'), ['a', 'b']),
        ...day('2026-07-07', keywordId('churn term'), ['a', 'b']),
        ...day('2026-07-08', keywordId('churn term'), ['x', 'y']),
      ],
    });

    const response = await api
      .get(`/apps/${id}/keywords`)
      .query({ sort: 'volatility' })
      .expect(200);
    const sorted = response.body as TrackedKeywordItem[];

    expect(sorted[0].text).toBe('churn term');
    expect(sorted[0].serpVolatility7d).toBe(100);
    expect(sorted[1].text).toBe('stable term');
    expect(sorted[1].serpVolatility7d).toBe(0);
    expect(
      sorted.slice(2).every((item) => item.serpVolatility7d === null),
    ).toBe(true);
  });

  it('suggests untracked metadata candidates by default', async () => {
    const id = await importApp();

    const response = await api
      .get(`/apps/${id}/keywords/suggestions`)
      .expect(200);
    const suggestions = response.body as KeywordSuggestion[];
    const texts = suggestions.map((item) => item.text);

    expect(suggestions.every((item) => item.strategy === 'metadata')).toBe(
      true,
    );
    expect(texts).toContain('markdown');
    expect(texts).not.toContain('habit');
  });

  it('still suggests a phrase the app tracks only in another market', async () => {
    const id = await importApp();

    await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['markdown'], country: 'de' })
      .expect(201);

    const german = await api
      .get(`/apps/${id}/keywords/suggestions`)
      .query({ country: 'de' })
      .expect(200);
    expect(
      (german.body as KeywordSuggestion[]).map((item) => item.text),
    ).not.toContain('markdown');

    const home = await api.get(`/apps/${id}/keywords/suggestions`).expect(200);
    expect(
      (home.body as KeywordSuggestion[]).map((item) => item.text),
    ).toContain('markdown');
  });

  it('suggests autocomplete terms with priority for the search strategy', async () => {
    const id = await importApp();

    const response = await api
      .get(`/apps/${id}/keywords/suggestions`)
      .query({ strategy: 'search' })
      .expect(200);
    const suggestions = response.body as KeywordSuggestion[];

    const productivity = suggestions.find(
      (item) => item.text === 'productivity',
    );
    expect(productivity?.strategy).toBe('search');
    expect(productivity?.priority).toBe(6000);
    expect(suggestions.some((item) => item.text === 'habit')).toBe(false);
  });

  it('answers the search suggestions of the seeds that answered', async () => {
    const id = await importApp();
    const tracked = await prisma.trackedKeyword.findMany({
      where: { appId: id, active: true },
      select: { keyword: { select: { text: true } } },
    });
    expect(tracked.length).toBeGreaterThan(1);
    const failing = tracked[0].keyword.text;
    registry.failingTerms = (term) => term === failing;
    registry.suggestCalls = [];

    try {
      const response = await api
        .get(`/apps/${id}/keywords/suggestions`)
        .query({ strategy: 'search' })
        .expect(200);

      expect(registry.suggestCalls.map((call) => call.term)).toContain(failing);
      expect(
        (response.body as KeywordSuggestion[]).map((item) => item.text),
      ).toContain('productivity');
    } finally {
      registry.failingTerms = () => false;
    }
  });

  it("answers the store's failure when every search lookup failed", async () => {
    const id = await importApp();
    registry.failingTerms = () => true;

    try {
      const response = await api
        .get(`/apps/${id}/keywords/suggestions`)
        .query({ strategy: 'search' })
        .expect(502);

      expect((response.body as ApiErrorEnvelope).message).toBe(
        'The App Store could not be reached. Try again in a few minutes.',
      );
    } finally {
      registry.failingTerms = () => false;
    }
  });

  describe('competitorSearch', () => {
    const competitorSearch = (id: string, country?: string) =>
      api.get(`/apps/${id}/keywords/suggestions`).query({
        strategy: 'competitorSearch',
        ...(country ? { country } : {}),
      });

    const seedCompetitors = async (): Promise<string> => {
      const primary = await prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.APP_STORE,
          storeAppId: '900100',
          country: 'us',
          name: 'Habit Pro',
        },
      });
      const keyword = await prisma.keyword.create({
        data: {
          text: 'habit tracker app',
          store: Store.APP_STORE,
          country: 'us',
        },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: primary.id,
          keywordId: keyword.id,
          source: 'MANUAL',
          active: true,
        },
      });
      for (const [storeAppId, name, title] of [
        ['900101', 'Streaks', 'Streaks: Habit Tracker'],
        ['900102', 'Goal Keeper', 'Goal Keeper: Habit Tracker & Goals'],
      ]) {
        const competitor = await prisma.app.create({
          data: {
            workspaceId: DEFAULT_WORKSPACE_ID,
            store: Store.APP_STORE,
            storeAppId,
            country: 'us',
            name,
            isCompetitor: true,
            primaryAppId: primary.id,
          },
        });
        await prisma.appSnapshot.create({
          data: { appId: competitor.id, title, description: 'x', raw: {} },
        });
        if (name === 'Streaks') {
          await prisma.appSnapshot.create({
            data: {
              appId: competitor.id,
              country: 'de',
              title: 'Streaks: Gewohnheiten Tracker',
              description: 'x',
              raw: {},
            },
          });
        }
      }
      return primary.id;
    };

    afterEach(() => {
      registry.answers = {};
      registry.failingTerms = () => false;
    });

    it('suggests the searches around the phrases competitors share', async () => {
      const id = await seedCompetitors();
      registry.answers = {
        'habit tracker': ['habit tracker for adhd', 'daily habit tracker'],
      };
      registry.suggestCalls = [];

      const response = await competitorSearch(id).expect(200);

      expect(response.body).toEqual([
        {
          text: 'habit tracker for adhd',
          strategy: 'competitorSearch',
          seed: 'habit tracker',
          usedByCount: 2,
        },
        {
          text: 'daily habit tracker',
          strategy: 'competitorSearch',
          seed: 'habit tracker',
          usedByCount: 2,
        },
      ]);
      expect(registry.suggestCalls[0]).toEqual({
        term: 'habit tracker',
        country: 'us',
      });
      expect(registry.suggestCalls.length).toBeLessThanOrEqual(5);
    });

    it('leaves out what the app tracks, competitor titles and app names', async () => {
      const id = await seedCompetitors();
      registry.answers = {
        'habit tracker': [
          'habit tracker app',
          'streaks habit tracker',
          'Habit Tracker: Daily',
          'habit planner',
        ],
      };

      const response = await competitorSearch(id).expect(200);

      expect(response.body).toEqual([]);
    });

    it("reads the competitors' listing of the requested market", async () => {
      const id = await seedCompetitors();
      registry.suggestCalls = [];

      await competitorSearch(id, 'de').expect(200);

      const terms = registry.suggestCalls.map((call) => call.term);
      expect(terms).toContain('gewohnheiten tracker');
      expect(terms).toContain('habit tracker');
      expect(registry.suggestCalls.every((call) => call.country === 'de')).toBe(
        true,
      );
    });

    it('answers nothing for an app without competitors', async () => {
      const id = await importApp();
      registry.suggestCalls = [];

      const response = await competitorSearch(id).expect(200);

      expect(response.body).toEqual([]);
      expect(registry.suggestCalls).toEqual([]);
    });

    it('answers the searches that answered when one seed fails', async () => {
      const id = await seedCompetitors();
      registry.answers = { 'habit tracker': ['habit tracker for adhd'] };
      registry.failingTerms = (term) => term !== 'habit tracker';

      const response = await competitorSearch(id).expect(200);

      expect(
        (response.body as KeywordSuggestion[]).map((item) => item.text),
      ).toEqual(['habit tracker for adhd']);
    });
  });

  it('suggests common terms from similar apps with usedByCount', async () => {
    const id = await importApp();

    const response = await api
      .get(`/apps/${id}/keywords/suggestions`)
      .query({ strategy: 'similar' })
      .expect(200);
    const suggestions = response.body as KeywordSuggestion[];

    const planner = suggestions.find((item) => item.text === 'planner');
    expect(planner?.strategy).toBe('similar');
    expect(planner?.usedByCount).toBe(2);
  });

  it('suggests common terms from the developer catalogue', async () => {
    const id = await importApp();

    const response = await api
      .get(`/apps/${id}/keywords/suggestions`)
      .query({ strategy: 'developer' })
      .expect(200);
    const suggestions = response.body as KeywordSuggestion[];

    const timer = suggestions.find((item) => item.text === 'timer');
    expect(timer?.strategy).toBe('developer');
    expect(timer?.usedByCount).toBe(2);
  });

  it('answers an empty seasonal list for a storefront that observes none of the events', async () => {
    const id = await importApp();

    const response = await api
      .get(`/apps/${id}/keywords/suggestions`)
      .query({ strategy: 'seasonal', country: 'kr' })
      .expect(200);

    expect(response.body).toEqual([]);
  });

  it('answers the seasonal list of the storefront the country query names', async () => {
    const id = await importApp();

    const response = await api
      .get(`/apps/${id}/keywords/suggestions`)
      .query({ strategy: 'seasonal', country: 'us' })
      .expect(200);

    const tracked = await prisma.trackedKeyword.findMany({
      where: { appId: id },
      select: { keyword: { select: { text: true } } },
    });
    expect(response.body).toEqual(
      seasonalSuggestions(
        new Date(),
        'us',
        new Set(tracked.map((row) => row.keyword.text)),
        QUERY_BOUNDS.suggestionsLimit.default,
      ),
    );
  });

  it('mines ranked untracked phrases from stored reviews', async () => {
    const id = await importApp();
    await prisma.review.createMany({
      data: [
        { appId: id, reviewId: 'rv1', score: 5, text: 'dark mode is great' },
        { appId: id, reviewId: 'rv2', score: 4, text: 'please add dark mode' },
        { appId: id, reviewId: 'rv3', score: 3, text: 'love the widget' },
      ],
    });

    const response = await api
      .get(`/apps/${id}/keywords/suggestions`)
      .query({ strategy: 'reviews' })
      .expect(200);
    const suggestions = response.body as KeywordSuggestion[];

    const darkMode = suggestions.find((item) => item.text === 'dark mode');
    expect(darkMode?.strategy).toBe('reviews');
    expect(darkMode?.usedByCount).toBe(2);
  });

  it('enqueues spider probes and aggregates them progressively', async () => {
    const id = await importApp();
    const spider = app.get(SpiderService);

    const started = await api
      .post(`/apps/${id}/keywords/spider`)
      .send({ term: 'Habit Tracker' })
      .expect(202);
    expect((started.body as SpiderEnqueueResult).enqueued).toBe(27);

    const empty = await api
      .get(`/apps/${id}/keywords/spider`)
      .query({ term: 'habit tracker' })
      .expect(200);
    const emptyStatus = empty.body as SpiderStatus;
    expect(emptyStatus.probesTotal).toBe(27);
    expect(emptyStatus.probesDone).toBe(0);
    expect(emptyStatus.complete).toBe(false);

    await asWorkspace(app, () =>
      spider.runSpiderProbe({
        appId: id,
        term: 'habit tracker',
        country: 'us',
        probe: '',
        workspaceId: DEFAULT_WORKSPACE_ID,
      }),
    );

    const afterOne = await api
      .get(`/apps/${id}/keywords/spider`)
      .query({ term: 'habit tracker' })
      .expect(200);
    const oneStatus = afterOne.body as SpiderStatus;
    expect(oneStatus.probesDone).toBe(1);
    const productivity = oneStatus.suggestions.find(
      (item) => item.text === 'productivity',
    );
    expect(productivity?.probes).toBe(1);
    expect(oneStatus.suggestions.some((item) => item.text === 'habit')).toBe(
      false,
    );

    await asWorkspace(app, () =>
      spider.runSpiderProbe({
        appId: id,
        term: 'habit tracker',
        country: 'us',
        probe: 'a',
        workspaceId: DEFAULT_WORKSPACE_ID,
      }),
    );

    const afterTwo = await api
      .get(`/apps/${id}/keywords/spider`)
      .query({ term: 'habit tracker' })
      .expect(200);
    const twoStatus = afterTwo.body as SpiderStatus;
    expect(twoStatus.probesDone).toBe(2);
    expect(
      twoStatus.suggestions.find((item) => item.text === 'productivity')
        ?.probes,
    ).toBe(2);

    const stillQueued = await api
      .post(`/apps/${id}/keywords/spider`)
      .send({ term: 'habit tracker' })
      .expect(202);
    expect((stillQueued.body as SpiderEnqueueResult).enqueued).toBe(0);

    await obliterateQueues(app);
    await pauseQueues(app);
    const reStarted = await api
      .post(`/apps/${id}/keywords/spider`)
      .send({ term: 'habit tracker' })
      .expect(202);
    expect((reStarted.body as SpiderEnqueueResult).enqueued).toBe(25);
  });

  it('runs the same term in two markets as two independent deep searches', async () => {
    const id = await importApp();
    const spider = app.get(SpiderService);

    await api
      .post(`/apps/${id}/keywords/spider`)
      .send({ term: 'habit tracker', country: 'de' })
      .expect(202);

    await asWorkspace(app, () =>
      spider.runSpiderProbe({
        appId: id,
        term: 'habit tracker',
        country: 'de',
        probe: '',
        workspaceId: DEFAULT_WORKSPACE_ID,
      }),
    );

    const german = await api
      .get(`/apps/${id}/keywords/spider`)
      .query({ term: 'habit tracker', country: 'de' })
      .expect(200);
    expect((german.body as SpiderStatus).probesDone).toBe(1);

    const home = await api
      .get(`/apps/${id}/keywords/spider`)
      .query({ term: 'habit tracker' })
      .expect(200);
    expect((home.body as SpiderStatus).probesDone).toBe(0);

    const restartHome = await api
      .post(`/apps/${id}/keywords/spider`)
      .send({ term: 'habit tracker' })
      .expect(202);
    expect((restartHome.body as SpiderEnqueueResult).enqueued).toBe(27);
  });

  it('probes the storefront the deep search asked for', async () => {
    const id = await importApp();
    const spider = app.get(SpiderService);
    registry.suggestCalls = [];

    await asWorkspace(app, () =>
      spider.runSpiderProbe({
        appId: id,
        term: 'habit tracker',
        country: 'de',
        probe: '',
        workspaceId: DEFAULT_WORKSPACE_ID,
      }),
    );

    expect(registry.suggestCalls).toEqual([
      { term: 'habit tracker', country: 'de' },
    ]);
  });

  it('falls back to the home market for a probe queued before markets existed', async () => {
    const id = await importApp();
    const spider = app.get(SpiderService);
    registry.suggestCalls = [];

    await asWorkspace(app, () =>
      spider.runSpiderProbe({
        appId: id,
        term: 'habit tracker',
        probe: '',
        workspaceId: DEFAULT_WORKSPACE_ID,
      }),
    );

    expect(registry.suggestCalls).toEqual([
      { term: 'habit tracker', country: 'us' },
    ]);
    const stored = await prisma.suggestProbe.findFirst({
      where: { appId: id, term: 'habit tracker' },
    });
    expect(stored?.country).toBe('us');
  });

  it('rejects a spider term shorter than two characters', async () => {
    const id = await importApp();

    await api
      .post(`/apps/${id}/keywords/spider`)
      .send({ term: 'a' })
      .expect(400);
  });

  it('checks a tracked google play keyword and writes ranking and serp rows', async () => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.game',
        country: 'us',
        name: 'Idle Tower Defense',
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'tower defense', store: Store.GOOGLE_PLAY, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });

    await asWorkspace(app, () =>
      app.get(RankingsService).checkKeyword(keyword.id),
    );

    const ranking = await prisma.keywordRanking.findFirst({
      where: { appId: you.id, keywordId: keyword.id },
    });
    expect(ranking?.position).toBe(1);
    expect(ranking?.depth).toBe(PLAY_SERP.length);

    const tracked = await api.get(`/apps/${you.id}/keywords`).expect(200);
    expect((tracked.body as TrackedKeywordItem[])[0].latestDepth).toBe(
      PLAY_SERP.length,
    );
    expect((tracked.body as TrackedKeywordItem[])[0].latestCheckedOn).toBe(
      ranking && utcDayOf(ranking.date),
    );

    const serp = await prisma.serpEntry.findMany({
      where: { keywordId: keyword.id },
      orderBy: { position: 'asc' },
    });
    expect(serp).toHaveLength(2);
    expect(serp[0].storeAppId).toBe('com.example.game');
    expect(serp[0].ratingCount).toBeNull();
  });

  it('records the depth a short store list reached for a keyword it misses', async () => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'missing-1',
        country: 'us',
        name: 'Missing One',
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'short list', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });
    registry.appStoreSearch = Array.from({ length: 30 }, (_, index) => ({
      storeAppId: `listed-${index + 1}`,
      title: `Listed ${index + 1}`,
    }));

    try {
      await asWorkspace(app, () =>
        app.get(RankingsService).checkKeyword(keyword.id),
      );
    } finally {
      registry.appStoreSearch = [];
    }

    const ranking = await prisma.keywordRanking.findFirst({
      where: { appId: you.id, keywordId: keyword.id },
    });
    expect(ranking?.position).toBeNull();
    expect(ranking?.depth).toBe(30);
    const tracked = await api.get(`/apps/${you.id}/keywords`).expect(200);
    expect((tracked.body as TrackedKeywordItem[])[0]).toMatchObject({
      latestPosition: null,
      latestDepth: 30,
    });
  });

  it('carries the result count of the latest check on the list', async () => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'empty-list-1',
        country: 'us',
        name: 'Empty List',
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'empty results', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });

    await asWorkspace(app, () =>
      app.get(RankingsService).checkKeyword(keyword.id),
    );

    const ranking = await prisma.keywordRanking.findFirst({
      where: { appId: you.id, keywordId: keyword.id },
    });
    expect(ranking).toMatchObject({
      position: null,
      depth: 200,
      resultCount: 0,
    });
    const tracked = await api.get(`/apps/${you.id}/keywords`).expect(200);
    expect((tracked.body as TrackedKeywordItem[])[0]).toMatchObject({
      latestPosition: null,
      latestDepth: 200,
      latestResultCount: 0,
    });
  });

  it('returns a null result count for a row stored without the field', async () => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'uncounted-1',
        country: 'us',
        name: 'Uncounted',
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'uncounted', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });
    await prisma.keywordRanking.create({
      data: {
        appId: you.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: keyword.id,
        date: new Date(),
        position: 5,
        depth: 100,
      },
    });

    const tracked = await api.get(`/apps/${you.id}/keywords`).expect(200);
    expect((tracked.body as TrackedKeywordItem[])[0]).toMatchObject({
      latestPosition: 5,
      latestDepth: 100,
      latestResultCount: null,
    });
  });

  it('keeps the top 50 results of an app store check', async () => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'deep-1',
        country: 'us',
        name: 'Deep One',
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'deep results', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });
    registry.appStoreSearch = Array.from({ length: 60 }, (_, index) => ({
      storeAppId: `deep-${index + 1}`,
      title: `Deep ${index + 1}`,
    }));

    try {
      await asWorkspace(app, () =>
        app.get(RankingsService).checkKeyword(keyword.id),
      );
    } finally {
      registry.appStoreSearch = [];
    }

    const serp = await prisma.serpEntry.findMany({
      where: { keywordId: keyword.id },
      orderBy: { position: 'asc' },
      select: { position: true },
    });
    expect(serp.map((row) => row.position)).toEqual(
      Array.from({ length: 50 }, (_, index) => index + 1),
    );
  });

  it('rejects empty and overly long keyword phrases', async () => {
    const id = await importApp();

    await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['   '] })
      .expect(400);

    await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['one two three four five six'] })
      .expect(400);
  });

  describe('a market that is not a storefront of the app store', () => {
    const playApp = () =>
      prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.GOOGLE_PLAY,
          storeAppId: 'com.example.game',
          country: 'us',
          name: 'Idle Tower Defense',
        },
      });

    const storeQueue = () =>
      app.get<Queue>(getQueueToken(QUEUES.APP_STORE), { strict: false });

    it.each([
      ['zz', 'zz is not an App Store storefront'],
      ['ad', 'ad is not an App Store storefront'],
    ])(
      'refuses to track an app store keyword in %j',
      async (country, message) => {
        const id = await importApp();

        const response = await api
          .post(`/apps/${id}/keywords`)
          .send({ keywords: ['habit'], country })
          .expect(400);

        expect((response.body as ApiErrorEnvelope).message).toBe(message);
        expect(await prisma.keyword.count({ where: { country } })).toBe(0);
      },
    );

    it('refuses to track a google play keyword in an app store only storefront', async () => {
      const play = await playApp();

      const response = await api
        .post(`/apps/${play.id}/keywords`)
        .send({ keywords: ['tower defense'], country: 'pw' })
        .expect(400);

      expect((response.body as ApiErrorEnvelope).message).toBe(
        'pw is not a Google Play location',
      );
      expect(await prisma.keyword.count({ where: { country: 'pw' } })).toBe(0);
    });

    it.each(['pw', 'xk'])(
      'tracks an app store keyword in the storefront %j',
      async (country) => {
        const id = await importApp();

        await api
          .post(`/apps/${id}/keywords`)
          .send({ keywords: ['habit'], country })
          .expect(201);

        expect(await prisma.keyword.count({ where: { country } })).toBe(1);
      },
    );

    it('tracks a google play keyword in a location the app store does not have', async () => {
      const play = await playApp();

      await api
        .post(`/apps/${play.id}/keywords`)
        .send({ keywords: ['tower defense'], country: 'ad' })
        .expect(201);

      const tracked = await prisma.trackedKeyword.findMany({
        where: { appId: play.id, keyword: { country: 'ad' } },
        select: { active: true, keyword: { select: { store: true } } },
      });
      expect(tracked).toEqual([
        { active: true, keyword: { store: Store.GOOGLE_PLAY } },
      ]);
    });

    it('starts no deep search in a market that is not a storefront', async () => {
      const id = await importApp();
      const before = await storeQueue().count();

      await api
        .post(`/apps/${id}/keywords/spider`)
        .send({ term: 'habit tracker', country: 'zz' })
        .expect(400);

      expect(await storeQueue().count()).toBe(before);
    });

    it.each(['zz', 'ad'])(
      'discards a queued app store deep search probe for the market %j',
      async (country) => {
        const id = await importApp();
        const spider = app.get(SpiderService);
        registry.suggestCalls = [];

        await asWorkspace(app, () =>
          spider.runSpiderProbe({
            appId: id,
            term: 'habit tracker',
            country,
            probe: '',
            workspaceId: DEFAULT_WORKSPACE_ID,
          }),
        );

        expect(registry.suggestCalls).toEqual([]);
        expect(await prisma.suggestProbe.count({ where: { country } })).toBe(0);
      },
    );

    it('suggests nothing from the store for a market that is not a storefront', async () => {
      const id = await importApp();
      registry.suggestCalls = [];

      await api
        .get(`/apps/${id}/keywords/suggestions`)
        .query({ strategy: 'search', country: 'zz' })
        .expect(400);

      expect(registry.suggestCalls).toEqual([]);
    });

    it('refuses to reactivate a keyword tracked in a market that is not a storefront', async () => {
      const id = await importApp();
      const keyword = await prisma.keyword.create({
        data: { text: 'habit', store: Store.APP_STORE, country: 'zz' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: id,
          keywordId: keyword.id,
          source: 'MANUAL',
          active: false,
        },
      });

      await api
        .patch(`/apps/${id}/keywords/${keyword.id}`)
        .send({ active: true })
        .expect(400);

      const tracked = await prisma.trackedKeyword.findUniqueOrThrow({
        where: { appId_keywordId: { appId: id, keywordId: keyword.id } },
      });
      expect(tracked.active).toBe(false);
    });

    it('still deactivates a keyword tracked in a market that is not a storefront', async () => {
      const id = await importApp();
      const keyword = await prisma.keyword.create({
        data: { text: 'habit', store: Store.APP_STORE, country: 'zz' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: id,
          keywordId: keyword.id,
          source: 'MANUAL',
          active: true,
        },
      });

      await api
        .patch(`/apps/${id}/keywords/${keyword.id}`)
        .send({ active: false })
        .expect(200);

      const tracked = await prisma.trackedKeyword.findUniqueOrThrow({
        where: { appId_keywordId: { appId: id, keywordId: keyword.id } },
      });
      expect(tracked.active).toBe(false);
    });
  });

  it('rejects a null active flag and leaves the keyword tracked', async () => {
    const id = await importApp();
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });

    await api
      .patch(`/apps/${id}/keywords/${keywordId}`)
      .send({ active: null })
      .expect(400);

    const tracked = await prisma.trackedKeyword.findUniqueOrThrow({
      where: { appId_keywordId: { appId: id, keywordId } },
    });
    expect(tracked.active).toBe(true);
  });

  it('keeps the stored active flag when the update omits it', async () => {
    const id = await importApp();
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    await api
      .patch(`/apps/${id}/keywords/${keywordId}`)
      .send({ active: false })
      .expect(200);

    const res = await api
      .patch(`/apps/${id}/keywords/${keywordId}`)
      .send({ relevance: 80 })
      .expect(200);

    expect(res.body as TrackedKeywordItem).toMatchObject({
      active: false,
      relevance: 80,
    });
  });

  it('returns score signals and the outdated flag next to every v1 field', async () => {
    const id = await importApp();
    const before = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const current = before.find((item) => item.text === 'habit');
    const outdated = before.find((item) => item.text === 'tracker');
    expect(current && outdated).toBeTruthy();

    await asWorkspace(app, () =>
      app.get(ScoringService).scoreKeyword(current?.keywordId ?? ''),
    );
    await prisma.keywordMetric.create({
      data: {
        keywordId: outdated?.keywordId ?? '',
        date: new Date('2026-07-01'),
        traffic: 5,
        difficulty: 4,
        stats: {},
        scoringSource: 'APPLE_SUGGEST_SEARCH',
        formulaVersion: 'app-store-v1',
        confidence: 'HIGH',
        capturedAt: new Date('2026-07-01T09:30:00.000Z'),
      },
    });

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const scored = items.find((item) => item.text === 'habit');
    const old = items.find((item) => item.text === 'tracker');

    expect(SUGGEST_REACH_STATUSES).toContain(
      scored?.scoreSignals?.suggestReach,
    );
    expect(scored?.scoreOutdated).toBe(false);
    expect(old?.scoreSignals).toBeNull();
    expect(old?.scoreOutdated).toBe(true);
    expect(old).toMatchObject({
      keywordId: expect.any(String) as string,
      text: 'tracker',
      country: 'us',
      source: expect.any(String) as string,
      active: true,
      latestPosition: null,
      latestDepth: null,
      latestCheckedOn: null,
      previousPosition: null,
      positionDelta1d: null,
      positionDelta7d: null,
      bestPosition: null,
      positionDeltaFromBest: null,
      daysInTier: null,
      heldTier: null,
      traffic: 5,
      difficulty: 4,
      volume: 50,
      relevance: expect.any(Number) as number,
      opportunity: expect.any(Number) as number,
      bucket: expect.any(String) as string,
      scoredAt: '2026-07-01',
      scoreProvenance: {
        source: 'APPLE_SUGGEST_SEARCH',
        formulaVersion: 'app-store-v1',
        capturedAt: '2026-07-01T09:30:00.000Z',
        confidence: 'HIGH',
      },
      serpVolatility7d: null,
    });
  });

  it('reports the best position, the gap to it and the days held in the tier', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(3),
          position: 5,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(2),
          position: 2,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(1),
          position: 1,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(0),
          position: 1,
          depth: 200,
        },
      ],
    });

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const item = items.find((entry) => entry.keywordId === keywordId);

    expect(item).toMatchObject({
      bestPosition: 1,
      positionDeltaFromBest: 0,
      daysInTier: 2,
    });
  });

  it('reads the best position and the held days from all retained rows', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(61),
          position: 1,
          depth: 200,
        },
        ...Array.from({ length: 61 }, (_, index) => ({
          appId: id,
          workspaceId,
          keywordId,
          date: day(60 - index),
          position: 5,
          depth: 200,
        })),
      ],
    });

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const item = items.find((entry) => entry.keywordId === keywordId);

    expect(item).toMatchObject({
      bestPosition: 1,
      positionDeltaFromBest: 4,
      daysInTier: 62,
      heldTier: 10,
    });
  });

  it('counts a better position as a day inside the held tier', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(1),
          position: 1,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(0),
          position: 2,
          depth: 200,
        },
      ],
    });

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const item = items.find((entry) => entry.keywordId === keywordId);

    expect(item).toMatchObject({
      bestPosition: 1,
      positionDeltaFromBest: 1,
      daysInTier: 2,
      heldTier: 3,
    });
  });

  it('reads the best position of the tracked app, not of a competitor in the same workspace', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(1),
          position: 5,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(0),
          position: 5,
          depth: 200,
        },
      ],
    });
    const competitor = await prisma.app.create({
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
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: competitor.id,
          workspaceId,
          keywordId,
          date: day(1),
          position: 1,
          depth: 200,
        },
        {
          appId: competitor.id,
          workspaceId,
          keywordId,
          date: day(0),
          position: 1,
          depth: 200,
        },
      ],
    });

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const item = items.find((entry) => entry.keywordId === keywordId);

    expect(item).toMatchObject({
      bestPosition: 5,
      positionDeltaFromBest: 0,
      daysInTier: 2,
      heldTier: 10,
    });
  });

  it('reports the day of the newest check of the tracked app, not of a competitor', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(5),
          position: 6,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(3),
          position: 5,
          depth: 200,
        },
      ],
    });
    const competitor = await prisma.app.create({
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
    await prisma.keywordRanking.create({
      data: {
        appId: competitor.id,
        workspaceId,
        keywordId,
        date: day(0),
        position: 1,
        depth: 200,
      },
    });

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const item = items.find((entry) => entry.keywordId === keywordId);

    expect(item).toMatchObject({
      latestPosition: 5,
      latestCheckedOn: utcDayOf(day(3)),
    });
  });

  it('yields no held days when the newest ranking row is stale', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(3),
          position: 1,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(2),
          position: 1,
          depth: 200,
        },
      ],
    });

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const item = items.find((entry) => entry.keywordId === keywordId);

    expect(item).toMatchObject({
      bestPosition: 1,
      positionDeltaFromBest: 0,
      daysInTier: null,
      heldTier: null,
    });
  });

  it('yields no held days while the keyword is paused', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(1),
          position: 1,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(0),
          position: 1,
          depth: 200,
        },
      ],
    });

    await api
      .patch(`/apps/${id}/keywords/${keywordId}`)
      .send({ active: false })
      .expect(200);

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const item = items.find((entry) => entry.keywordId === keywordId);

    expect(item).toMatchObject({
      active: false,
      bestPosition: 1,
      daysInTier: null,
      heldTier: null,
    });
  });
  it('counts only the current run when an out of tier day splits it', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(4),
          position: 3,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(3),
          position: 3,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(2),
          position: 40,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(1),
          position: 3,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(0),
          position: 3,
          depth: 200,
        },
      ],
    });

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const item = items.find((entry) => entry.keywordId === keywordId);

    expect(item).toMatchObject({
      bestPosition: 3,
      positionDeltaFromBest: 0,
      daysInTier: 2,
      heldTier: 3,
    });
  });

  it('ends the held count at a day without a check', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(2),
          position: 3,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(0),
          position: 3,
          depth: 200,
        },
      ],
    });

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const item = items.find((entry) => entry.keywordId === keywordId);

    expect(item).toMatchObject({
      bestPosition: 3,
      positionDeltaFromBest: 0,
      daysInTier: 1,
      heldTier: 3,
    });
  });

  it('computes the hold facts on the list and leaves them out elsewhere', async () => {
    const id = await importApp();
    const { workspaceId } = await prisma.app.findUniqueOrThrow({
      where: { id },
      select: { workspaceId: true },
    });
    const { keywordId } = await prisma.trackedKeyword.findFirstOrThrow({
      where: { appId: id, active: true, keyword: { is: { text: 'habit' } } },
      select: { keywordId: true },
    });
    const day = (offset: number) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(1),
          position: 1,
          depth: 200,
        },
        {
          appId: id,
          workspaceId,
          keywordId,
          date: day(0),
          position: 1,
          depth: 200,
        },
      ],
    });

    const patched = await api
      .patch(`/apps/${id}/keywords/${keywordId}`)
      .send({ relevance: 70 })
      .expect(200);
    expect(patched.body as TrackedKeywordItem).not.toHaveProperty(
      'bestPosition',
    );
    expect(patched.body).not.toHaveProperty('positionDeltaFromBest');
    expect(patched.body).not.toHaveProperty('daysInTier');
    expect(patched.body).not.toHaveProperty('heldTier');

    const added = await api
      .post(`/apps/${id}/keywords`)
      .send({ keywords: ['another habit'] })
      .expect(201);
    const addedRow = (added.body as TrackedKeywordItem[]).find(
      (item) => item.keywordId === keywordId,
    );
    expect(addedRow).not.toHaveProperty('bestPosition');

    const field = await api
      .put(`/apps/${id}/keyword-field`)
      .send({ text: 'habit' })
      .expect(200);
    const fieldRow = (field.body as KeywordFieldResult).tracked.find(
      (item) => item.keywordId === keywordId,
    );
    expect(fieldRow).toBeTruthy();
    expect(fieldRow).not.toHaveProperty('bestPosition');

    const items = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    expect(items.find((entry) => entry.keywordId === keywordId)).toMatchObject({
      bestPosition: 1,
      positionDeltaFromBest: 0,
      daysInTier: 2,
      heldTier: 1,
    });
  });
  describe('tags and notes', () => {
    const tracked = async (): Promise<{ id: string; keywordId: string }> => {
      const id = await importApp();
      const added = await api
        .post(`/apps/${id}/keywords`)
        .send({ keywords: ['streak counter'] })
        .expect(201);
      const [item] = added.body as TrackedKeywordItem[];
      return { id, keywordId: item.keywordId };
    };

    const listed = async (id: string, keywordId: string) =>
      (
        (await api.get(`/apps/${id}/keywords`).expect(200))
          .body as TrackedKeywordItem[]
      ).find((item) => item.keywordId === keywordId);

    it('stores normalized tags and lists them', async () => {
      const { id, keywordId } = await tracked();

      const patched = await api
        .patch(`/apps/${id}/keywords/${keywordId}`)
        .send({ tags: ['Core', ' brand '] })
        .expect(200);

      expect((patched.body as TrackedKeywordItem).tags).toEqual([
        'core',
        'brand',
      ]);
      expect((await listed(id, keywordId))?.tags).toEqual(['core', 'brand']);
    });

    it('clears tags and repeats a list idempotently', async () => {
      const { id, keywordId } = await tracked();
      const path = `/apps/${id}/keywords/${keywordId}`;

      await api
        .patch(path)
        .send({ tags: ['core'] })
        .expect(200);
      const again = await api
        .patch(path)
        .send({ tags: ['core'] })
        .expect(200);
      expect((again.body as TrackedKeywordItem).tags).toEqual(['core']);

      const cleared = await api.patch(path).send({ tags: [] }).expect(200);
      expect((cleared.body as TrackedKeywordItem).tags).toEqual([]);
    });

    it('trims a note and stores a blank or null note as none', async () => {
      const { id, keywordId } = await tracked();
      const path = `/apps/${id}/keywords/${keywordId}`;

      const noted = await api
        .patch(path)
        .send({ note: '  seasonal  ' })
        .expect(200);
      expect((noted.body as TrackedKeywordItem).note).toBe('seasonal');

      for (const note of ['', null]) {
        const cleared = await api.patch(path).send({ note }).expect(200);
        expect((cleared.body as TrackedKeywordItem).note).toBeNull();
      }
    });

    it('applies active and tags from one request', async () => {
      const { id, keywordId } = await tracked();

      const patched = await api
        .patch(`/apps/${id}/keywords/${keywordId}`)
        .send({ active: false, tags: ['core'] })
        .expect(200);

      expect(patched.body as TrackedKeywordItem).toMatchObject({
        active: false,
        tags: ['core'],
      });
    });

    it('keeps the note when a later update leaves it out', async () => {
      const { id, keywordId } = await tracked();
      const path = `/apps/${id}/keywords/${keywordId}`;
      await api.patch(path).send({ note: 'push in may' }).expect(200);

      await api.patch(path).send({ active: false }).expect(200);
      await api
        .patch(path)
        .send({ tags: ['core'] })
        .expect(200);

      expect((await listed(id, keywordId))?.note).toBe('push in may');
    });

    it('refuses nine tags and keeps the stored list', async () => {
      const { id, keywordId } = await tracked();
      const path = `/apps/${id}/keywords/${keywordId}`;
      await api
        .patch(path)
        .send({ tags: ['core'] })
        .expect(200);

      await api
        .patch(path)
        .send({ tags: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] })
        .expect(400);

      expect((await listed(id, keywordId))?.tags).toEqual(['core']);
    });

    it.each([{ tags: null }, { tags: ['ok', 7] }, { tags: ['#hash'] }])(
      'refuses %j with the standard envelope',
      async (body) => {
        const { id, keywordId } = await tracked();

        const response = await api
          .patch(`/apps/${id}/keywords/${keywordId}`)
          .send(body)
          .expect(400);

        expect((response.body as ApiErrorEnvelope).statusCode).toBe(400);
      },
    );

    it('refuses a note over the limit', async () => {
      const { id, keywordId } = await tracked();

      await api
        .patch(`/apps/${id}/keywords/${keywordId}`)
        .send({ note: 'x'.repeat(501) })
        .expect(400);
    });

    it('answers 404 for a keyword the app does not track', async () => {
      const id = await importApp();

      await api
        .patch(`/apps/${id}/keywords/missing`)
        .send({ tags: ['core'] })
        .expect(404);
    });
  });

  describe('keyword class', () => {
    const tracked = async (): Promise<{ id: string; keywordId: string }> => {
      const id = await importApp();
      const added = await api
        .post(`/apps/${id}/keywords`)
        .send({ keywords: ['streak counter'] })
        .expect(201);
      const [item] = added.body as TrackedKeywordItem[];
      return { id, keywordId: item.keywordId };
    };

    const patch = (id: string, keywordId: string, body: object) =>
      api.patch(`/apps/${id}/keywords/${keywordId}`).send(body);

    const listed = async (id: string, keywordId: string) =>
      (
        (await api.get(`/apps/${id}/keywords`).expect(200))
          .body as TrackedKeywordItem[]
      ).find((item) => item.keywordId === keywordId);

    const stored = (keywordId: string) =>
      prisma.trackedKeyword.findFirstOrThrow({
        where: { keywordId },
        select: { keywordClass: true },
      });

    it("keeps the owner's class across reads and other edits", async () => {
      const { id, keywordId } = await tracked();
      expect((await listed(id, keywordId))?.keywordClass).toBe('generic');

      const patched = await patch(id, keywordId, {
        keywordClass: 'ownBrand',
      }).expect(200);
      expect(patched.body).toMatchObject({
        keywordClass: 'ownBrand',
        keywordClassSource: 'owner',
      });
      expect(await listed(id, keywordId)).toMatchObject({
        keywordClass: 'ownBrand',
        keywordClassSource: 'owner',
      });

      await patch(id, keywordId, { note: 'x' }).expect(200);
      expect(await listed(id, keywordId)).toMatchObject({
        keywordClass: 'ownBrand',
        keywordClassSource: 'owner',
      });
    });

    it('goes back to the detected class with null', async () => {
      const { id, keywordId } = await tracked();
      await patch(id, keywordId, { keywordClass: 'ownBrand' }).expect(200);

      const cleared = await patch(id, keywordId, {
        keywordClass: null,
      }).expect(200);

      expect(cleared.body).toMatchObject({
        keywordClass: 'generic',
        keywordClassSource: 'detected',
      });
      await expect(stored(keywordId)).resolves.toEqual({ keywordClass: null });
    });

    it('marks a possible brand until the owner answers', async () => {
      const id = await importApp();
      const added = await api
        .post(`/apps/${id}/keywords`)
        .send({ keywords: ['obsidian'] })
        .expect(201);
      const keywordId =
        (added.body as TrackedKeywordItem[]).find(
          (item) => item.text === 'obsidian',
        )?.keywordId ?? '';
      const leaders = ['Obsidian - Notes', 'Obsidian Stones', 'Obsidian Icons'];
      const stats = {
        top10: leaders.map((title, index) => ({
          title,
          developer: `Studio ${index}`,
          storeAppId: `leader-${index}`,
        })),
      };
      await prisma.keywordMetric.create({
        data: { keywordId, date: new Date(utcDateKey()), stats },
      });

      expect(await listed(id, keywordId)).toMatchObject({
        keywordClass: 'generic',
        possibleBrand: true,
      });

      const answered = await patch(id, keywordId, {
        keywordClass: 'generic',
      }).expect(200);
      expect(answered.body).not.toHaveProperty('possibleBrand');

      const cleared = await patch(id, keywordId, {
        keywordClass: null,
      }).expect(200);
      expect(cleared.body).toMatchObject({ possibleBrand: true });
    });

    it.each(['brand', '', 3])(
      'refuses %j as a class and stores nothing',
      async (keywordClass) => {
        const { id, keywordId } = await tracked();

        await patch(id, keywordId, { keywordClass }).expect(400);

        await expect(stored(keywordId)).resolves.toEqual({
          keywordClass: null,
        });
      },
    );

    it('sets the class of a paused keyword', async () => {
      const { id, keywordId } = await tracked();
      await patch(id, keywordId, { active: false }).expect(200);

      const patched = await patch(id, keywordId, {
        keywordClass: 'competitorBrand',
      }).expect(200);

      expect(patched.body).toMatchObject({
        active: false,
        keywordClass: 'competitorBrand',
        keywordClassSource: 'owner',
      });
    });

    it('answers 404 for a keyword another app tracks', async () => {
      const { keywordId } = await tracked();
      const other = await prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.APP_STORE,
          storeAppId: 'other-app',
          country: 'us',
        },
      });

      await patch(other.id, keywordId, { keywordClass: 'generic' }).expect(404);
      await expect(stored(keywordId)).resolves.toEqual({ keywordClass: null });
    });
  });
});
