import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import {
  ApiErrorEnvelope,
  MetadataAssistantResult,
  MetadataAssistantStatus,
  KEYWORD_FIELD_CHAR_LIMIT,
  MetadataAuditResult,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import {
  AiCompletion,
  AiStructuredRequest,
  AI_CLIENT_RESOLVER,
} from '../src/ai/openai.client';
import { aiCompletion } from '../src/ai/ai-completion.fixture';
import { stubAiClient } from '../src/ai/ai-client.fixture';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';

const D0 = new Date('2026-07-01T00:00:00.000Z');

const structured = jest
  .fn<Promise<AiCompletion>, [AiStructuredRequest]>()
  .mockResolvedValue(
    aiCompletion({
      drafts: [
        {
          field: 'title',
          value: 'Habit Tracker: Daily Goals',
          rationale: 'Adds the primary keyword.',
        },
        {
          field: 'subtitle',
          value: 'Sleep Timer & Water Log',
          rationale: 'Secondary keywords with no title repeats.',
        },
        {
          field: 'keywordField',
          value: 'goal,water,reminder,sleep',
          rationale: 'Covers uncovered terms in singular form.',
        },
      ],
    }),
  );

const fakeAiClient = stubAiClient(structured, 'gpt-4o');

const lastPrompt = (): string => {
  const part = structured.mock.lastCall?.[0].content[0];
  return part?.type === 'text' ? part.text : '';
};

describe('MetadataController (e2e)', () => {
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

  const seed = async (withKeywordField: boolean): Promise<string> => {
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
        description: 'Build better habits.',
        raw: {},
        capturedAt: D0,
      },
    });

    const rows: Array<{
      text: string;
      source: 'MANUAL' | 'KEYWORD_FIELD';
      traffic: number;
      difficulty: number;
    }> = [
      { text: 'habit tracker', source: 'MANUAL', traffic: 8, difficulty: 3 },
      { text: 'daily goals', source: 'MANUAL', traffic: 7, difficulty: 2 },
      { text: 'sleep timer', source: 'MANUAL', traffic: 6, difficulty: 4 },
    ];
    if (withKeywordField) {
      rows.push({
        text: 'water reminder',
        source: 'KEYWORD_FIELD',
        traffic: 5,
        difficulty: 3,
      });
    }

    for (const row of rows) {
      const keyword = await prisma.keyword.create({
        data: { text: row.text, store: Store.APP_STORE, country: 'us' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: created.id,
          keywordId: keyword.id,
          source: row.source,
          active: true,
        },
      });
      await prisma.keywordMetric.create({
        data: {
          keywordId: keyword.id,
          date: D0,
          traffic: row.traffic,
          difficulty: row.difficulty,
        },
      });
    }
    if (withKeywordField) {
      await prisma.keywordField.create({
        data: {
          appId: created.id,
          workspaceId: DEFAULT_WORKSPACE_ID,
          localization: 'en-US',
          phrases: ['water reminder'],
        },
      });
    }
    return created.id;
  };

  const seedPlay = async (): Promise<string> => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.app',
        country: 'us',
        name: 'Habit Tracker',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: created.id,
        title: 'Habit Tracker',
        summary: 'Build daily goals and log water every single day',
        description:
          'Build better habits with reminders and a sleep timer inside.',
        raw: {},
        capturedAt: D0,
      },
    });

    const rows = [
      { text: 'habit tracker', traffic: 8, difficulty: 3 },
      { text: 'daily goals', traffic: 7, difficulty: 2 },
      { text: 'sleep timer', traffic: 6, difficulty: 4 },
    ];
    for (const row of rows) {
      const keyword = await prisma.keyword.create({
        data: { text: row.text, store: Store.GOOGLE_PLAY, country: 'us' },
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
          traffic: row.traffic,
          difficulty: row.difficulty,
        },
      });
    }
    return created.id;
  };

  it('reports field limits, coverage and a rule-respecting suggestion', async () => {
    const id = await seed(false);

    const response = await api.get(`/apps/${id}/metadata/audit`).expect(200);
    const result = response.body as MetadataAuditResult;

    const title = result.fields.find((field) => field.field === 'title');
    expect(title?.chars).toBe('Habit Tracker'.length);
    expect(title?.limit).toBe(30);
    expect(result.fields.map((field) => field.field)).not.toContain(
      'keywordField',
    );

    const covered = result.coverage.find((row) => row.text === 'habit tracker');
    expect(
      covered?.fields.find((field) => field.field === 'title')?.covered,
    ).toBe(true);
    expect(covered?.fields.map((field) => field.field)).toEqual([
      'title',
      'subtitle',
      'keywordField',
    ]);
    expect(covered?.uncovered).toBe(false);
    const uncovered = result.coverage.find((row) => row.text === 'sleep timer');
    expect(uncovered?.uncovered).toBe(true);

    const suggestion = result.keywordFieldSuggestion;
    expect(suggestion).not.toBeNull();
    expect(suggestion?.charactersUsed).toBeLessThanOrEqual(100);
    expect(suggestion?.value).not.toContain(', ');
    expect(suggestion?.addedTerms).toContain('goals');
  });

  it('suggests focus as focus, not focu', async () => {
    const id = await seed(false);
    const keyword = await prisma.keyword.create({
      data: { text: 'focus music', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });

    const response = await api.get(`/apps/${id}/metadata/audit`).expect(200);
    const suggestion = (response.body as MetadataAuditResult)
      .keywordFieldSuggestion;

    expect(suggestion?.addedTerms).toContain('focus music');
    expect(suggestion?.value.split(',')).not.toContain('focu music');
    expect(suggestion?.value).not.toMatch(/focu(,|$| )/);
  });

  it('suggests a keyword field that still passes the checks once it is saved', async () => {
    const id = await seed(true);
    const keyword = await prisma.keyword.create({
      data: { text: 'habit planner', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });
    const audit = async () =>
      (await api.get(`/apps/${id}/metadata/audit`).expect(200))
        .body as MetadataAuditResult;

    const added = (await audit()).keywordFieldSuggestion?.addedTerms ?? [];
    expect([...added].sort()).toEqual(['goals', 'planner', 'sleep timer']);

    await api
      .put(`/apps/${id}/keyword-field?localization=en-US`)
      .send({ text: ['water reminder', ...added].join(',') })
      .expect(200);
    const saved = await audit();

    expect(
      saved.fields
        .find((field) => field.field === 'keywordField')
        ?.issues.filter((issue) => issue.severity === 'error'),
    ).toEqual([]);
    expect(saved.coverage.filter((row) => row.uncovered)).toEqual([]);
    expect(saved.keywordFieldSuggestion?.addedTerms).toEqual([]);
  });

  it('packs every polish keyword that fits the 100 character suggestion', async () => {
    const id = await seed(false);
    const polish = [
      'zażółć',
      'gęślą',
      'jaźń',
      'łódź',
      'źrebię',
      'ćma',
      'żółw',
      'świeca',
      'mąka',
      'ślimak',
      'pączek',
      'żaba',
      'źdźbło',
      'ćwierć',
    ];
    for (const text of polish) {
      const keyword = await prisma.keyword.create({
        data: { text, store: Store.APP_STORE, country: 'us' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: id,
          keywordId: keyword.id,
          source: 'MANUAL',
          active: true,
        },
      });
    }

    const response = await api.get(`/apps/${id}/metadata/audit`).expect(200);
    const suggestion = (response.body as MetadataAuditResult)
      .keywordFieldSuggestion;

    const value = suggestion?.value ?? '';
    expect(suggestion?.addedTerms).toHaveLength(15);
    expect(value.length).toBeLessThanOrEqual(KEYWORD_FIELD_CHAR_LIMIT);
    expect(suggestion?.charactersUsed).toBe(value.length);
    expect(suggestion?.charactersLimit).toBe(KEYWORD_FIELD_CHAR_LIMIT);
  });

  it('counts a pasted keyword field in characters', async () => {
    const id = await seed(false);
    const keyword = await prisma.keyword.create({
      data: { text: 'zażółć', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: id,
        keywordId: keyword.id,
        source: 'KEYWORD_FIELD',
        active: true,
      },
    });
    await prisma.keywordField.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        localization: 'en-US',
        phrases: ['zażółć'],
      },
    });

    const response = await api.get(`/apps/${id}/metadata/audit`).expect(200);
    const keywordField = (response.body as MetadataAuditResult).fields.find(
      (field) => field.field === 'keywordField',
    );

    expect(keywordField?.value).toBe('zażółć');
    expect(keywordField?.chars).toBe(6);
  });

  it('lints the keyword field of a localized view against its own title', async () => {
    const id = await seed(false);
    await prisma.appSnapshot.create({
      data: {
        appId: id,
        country: 'pl',
        localization: 'pl',
        title: 'Nawyki Tracker',
        subtitle: 'Codzienne cele',
        description: 'Opis',
        raw: {},
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: id,
        country: 'pl',
        title: 'Habits',
        description: 'd',
        raw: {},
      },
    });
    await prisma.keywordField.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        localization: 'pl',
        phrases: ['nawyki', 'cel'],
      },
    });

    const response = await api
      .get(`/apps/${id}/metadata/audit`)
      .query({ country: 'pl', localization: 'pl' })
      .expect(200);
    const card = (response.body as MetadataAuditResult).fields.find(
      (field) => field.field === 'keywordField',
    );

    expect(card?.value).toBe('nawyki,cel');
    expect(card?.issues.map((issue) => issue.rule)).toContain(
      'repeats-title-word',
    );
  });

  it('shows the keyword field of an app whose home country is no storefront', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '5550002222',
        country: 'uk',
        name: 'Imported Before Storefronts',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: created.id,
        title: 'Habit Tracker',
        description: 'Build better habits.',
        raw: {},
        capturedAt: D0,
      },
    });
    await prisma.keywordField.create({
      data: {
        appId: created.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        localization: 'en-GB',
        phrases: ['water reminder'],
      },
    });

    const response = await api
      .get(`/apps/${created.id}/metadata/audit`)
      .expect(200);
    const card = (response.body as MetadataAuditResult).fields.find(
      (field) => field.field === 'keywordField',
    );

    expect(card?.value).toBe('water reminder');
  });

  it('includes the keyword field when it has been pasted', async () => {
    const id = await seed(true);

    const response = await api.get(`/apps/${id}/metadata/audit`).expect(200);
    const result = response.body as MetadataAuditResult;

    const keywordField = result.fields.find(
      (field) => field.field === 'keywordField',
    );
    expect(keywordField).toBeDefined();
    expect(keywordField?.limit).toBe(100);
    expect(keywordField?.chars).toBe('water reminder'.length);
  });

  it('counts the words of a japanese listing as covered by that listing', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '667861049',
        country: 'jp',
        name: 'メルカリ',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: created.id,
        title: 'メルカリ - フリマアプリ',
        subtitle: 'フリマアプリで簡単ショッピング 日本最大のフリマを楽しもう',
        description: '',
        raw: {},
        capturedAt: D0,
      },
    });
    const texts = [
      'メルカリ',
      'フリマアプリ',
      '簡単ショッピング',
      'ショッピング',
    ];
    for (const text of texts) {
      const keyword = await prisma.keyword.create({
        data: { text, store: Store.APP_STORE, country: 'jp' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: created.id,
          keywordId: keyword.id,
          source: 'SUBTITLE',
          active: true,
        },
      });
      await prisma.keywordMetric.create({
        data: { keywordId: keyword.id, date: D0, traffic: 8, difficulty: 3 },
      });
    }

    const response = await api
      .get(`/apps/${created.id}/metadata/audit`)
      .expect(200);
    const result = response.body as MetadataAuditResult;

    expect(
      result.coverage
        .filter((row) => row.uncovered)
        .map((row) => row.text)
        .sort(),
    ).toEqual([]);
    const shopping = result.coverage.find((row) => row.text === 'ショッピング');
    expect(
      shopping?.fields.find((field) => field.field === 'subtitle')?.covered,
    ).toBe(true);
    expect(result.keywordFieldSuggestion?.addedTerms).toEqual([]);
  });

  it('audits a google play app across title, short description and description', async () => {
    const id = await seedPlay();

    const response = await api.get(`/apps/${id}/metadata/audit`).expect(200);
    const result = response.body as MetadataAuditResult;

    expect(result.store).toBe(Store.GOOGLE_PLAY);
    expect(result.fields.map((field) => field.field)).toEqual([
      'title',
      'shortDescription',
      'description',
    ]);

    const shortDescription = result.fields.find(
      (field) => field.field === 'shortDescription',
    );
    expect(shortDescription?.limit).toBe(80);
    expect(shortDescription?.indexed).toBe(true);

    const description = result.fields.find(
      (field) => field.field === 'description',
    );
    expect(description?.limit).toBe(4000);
    expect(description?.indexed).toBe(true);

    const coverageFields = result.coverage[0]?.fields.map(
      (field) => field.field,
    );
    expect(coverageFields).toEqual([
      'title',
      'shortDescription',
      'description',
    ]);

    const inDescription = result.coverage.find(
      (row) => row.text === 'sleep timer',
    );
    expect(
      inDescription?.fields.find((field) => field.field === 'description')
        ?.covered,
    ).toBe(true);
    expect(inDescription?.uncovered).toBe(false);

    expect(result.keywordFieldSuggestion).toBeNull();
  });

  it('reports the metadata assistant configured', async () => {
    const response = await api.get('/metadata/assistant').expect(200);
    expect(response.body as MetadataAssistantStatus).toEqual({
      configured: true,
      model: 'gpt-4o',
    });
  });

  it('generates linted drafts for the store indexed fields', async () => {
    const id = await seed(false);

    const response = await api
      .post(`/apps/${id}/metadata/assistant`)
      .send({ instructions: 'be punchy' })
      .expect(201);
    const result = response.body as MetadataAssistantResult;

    expect(result.model).toBe('gpt-4o');
    expect(result.drafts.map((draft) => draft.field)).toEqual([
      'title',
      'subtitle',
      'keywordField',
    ]);
    const title = result.drafts.find((draft) => draft.field === 'title');
    expect(title?.chars).toBeLessThanOrEqual(30);
    expect(title?.limit).toBe(30);
    expect(Array.isArray(title?.issues)).toBe(true);
  });

  it('returns 404 when generating drafts for an unknown app', async () => {
    await api.post('/apps/missing/metadata/assistant').send({}).expect(404);
  });

  it('rejects drafting a field the store does not support', async () => {
    const id = await seed(false);
    await api
      .post(`/apps/${id}/metadata/assistant`)
      .send({ fields: ['promotionalText'] })
      .expect(400);
  });

  it('drafts a chosen localization and names the storefronts that read it', async () => {
    const id = await seed(false);

    const response = await api
      .post(`/apps/${id}/metadata/assistant`)
      .send({ localization: 'es-MX' })
      .expect(201);
    const result = response.body as MetadataAssistantResult;

    expect(result.localization).toBe('es-MX');
    expect(result.drafts.map((draft) => draft.field)).toEqual([
      'title',
      'subtitle',
      'keywordField',
    ]);
    expect(lastPrompt()).toContain(
      'Target localization: Spanish (Mexico) (es-MX).',
    );
    expect(lastPrompt()).toContain(
      "Storefronts among this app's markets that read it: US.",
    );
  });

  it('echoes no localization for the primary listing', async () => {
    const id = await seed(false);

    const response = await api
      .post(`/apps/${id}/metadata/assistant`)
      .send({})
      .expect(201);

    expect((response.body as MetadataAssistantResult).localization).toBeNull();
    expect(lastPrompt()).not.toContain('Target localization');
  });

  it('treats a null localization as the primary listing', async () => {
    const id = await seed(false);

    const response = await api
      .post(`/apps/${id}/metadata/assistant`)
      .send({ localization: null })
      .expect(201);

    expect((response.body as MetadataAssistantResult).localization).toBeNull();
  });

  it('refuses a localization that is not an app store id', async () => {
    const id = await seed(false);

    const response = await api
      .post(`/apps/${id}/metadata/assistant`)
      .send({ localization: 'es-mx' })
      .expect(400);

    expect((response.body as ApiErrorEnvelope).message).toContain(
      'localization must be one of the following values',
    );
  });

  it('refuses a localization for a google play app', async () => {
    const id = await seedPlay();

    const response = await api
      .post(`/apps/${id}/metadata/assistant`)
      .send({ localization: 'es-MX' })
      .expect(400);

    expect((response.body as ApiErrorEnvelope).message).toContain(
      'GOOGLE_PLAY does not support drafting a localization',
    );
  });

  it('names every tracked market that reads the localization and honours the fields', async () => {
    const id = await seed(false);
    const keyword = await prisma.keyword.create({
      data: { text: 'temporizador', store: Store.APP_STORE, country: 'mx' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });

    const response = await api
      .post(`/apps/${id}/metadata/assistant`)
      .send({ localization: 'es-MX', fields: ['keywordField'] })
      .expect(201);

    expect(
      (response.body as MetadataAssistantResult).drafts.map(
        (draft) => draft.field,
      ),
    ).toEqual(['keywordField']);
    expect(lastPrompt()).toContain(
      "Storefronts among this app's markets that read it: US, MX.",
    );
    expect(lastPrompt()).toContain('Draft these fields only: keywordField.');
  });

  it('counts a latin word written against japanese text as covered', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '579581125',
        country: 'jp',
        name: 'SmartNews',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: created.id,
        title: 'スマートニュース｜ニュースアプリ・ポイ活・クーポン・天気',
        subtitle: 'AIが3行要約。飲食店のクーポン、雨雲レーダー、ポイントも',
        description: '',
        raw: {},
        capturedAt: D0,
      },
    });
    for (const text of ['ai', 'クーポン']) {
      const keyword = await prisma.keyword.create({
        data: { text, store: Store.APP_STORE, country: 'jp' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: created.id,
          keywordId: keyword.id,
          source: 'SUBTITLE',
          active: true,
        },
      });
    }

    const audit = await api
      .get(`/apps/${created.id}/metadata/audit`)
      .expect(200);
    const coverage = (audit.body as MetadataAuditResult).coverage.map(
      ({ text, uncovered, fields }) => ({
        text,
        uncovered,
        subtitle: fields.find((field) => field.field === 'subtitle')?.covered,
      }),
    );
    expect(coverage).toEqual(
      expect.arrayContaining([
        { text: 'ai', uncovered: false, subtitle: true },
        { text: 'クーポン', uncovered: false, subtitle: true },
      ]),
    );

    const keywords = await api.get(`/apps/${created.id}/keywords`).expect(200);
    const ai = (keywords.body as TrackedKeywordItem[]).find(
      (item) => item.text === 'ai',
    );
    expect(ai?.relevance).toBe(100);
  });
});
