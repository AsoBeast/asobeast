import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import {
  ApiErrorEnvelope,
  ChangeTextComparison,
  ChangeTimeline,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { addDays, utcToday } from '../src/analytics/analytics.support';
import { ChangesService } from '../src/changes/changes.service';
import { textHash } from '../src/changes/listing-texts';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

describe('Change stored text comparison (e2e)', () => {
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
    }).compile();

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

  const seedText = (
    appId: string,
    field: 'summary' | 'description',
    text: string,
  ) =>
    prisma.listingText.create({
      data: {
        appId,
        field,
        text,
        hash: textHash(text),
      },
    });

  it('returns the stored before and after texts for own and competitor events across markets', async () => {
    const primary = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '111',
        country: 'us',
        name: 'Mine',
      },
    });
    const competitor = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '222',
        country: 'us',
        name: 'Rival',
        isCompetitor: true,
        primaryAppId: primary.id,
      },
    });

    const [descBefore, descAfter, sumAfter, rivalBefore, rivalAfter] =
      await Promise.all([
        seedText(primary.id, 'description', 'Old description text'),
        seedText(primary.id, 'description', 'New description text'),
        seedText(primary.id, 'summary', 'First short text'),
        seedText(competitor.id, 'description', 'Rival old'),
        seedText(competitor.id, 'description', 'Rival new'),
      ]);

    const ownEvent = await prisma.changeEvent.create({
      data: {
        appId: primary.id,
        country: 'de',
        localization: 'de',
        field: 'description',
        before: String('Old description text'.length),
        after: String('New description text'.length),
        beforeTextId: descBefore.id,
        afterTextId: descAfter.id,
        capturedAt: addDays(utcToday(), -2),
      },
    });
    const afterOnlyEvent = await prisma.changeEvent.create({
      data: {
        appId: primary.id,
        field: 'summary',
        before: null,
        after: String('First short text'.length),
        afterTextId: sumAfter.id,
        capturedAt: addDays(utcToday(), -1),
      },
    });
    const competitorEvent = await prisma.changeEvent.create({
      data: {
        appId: competitor.id,
        field: 'description',
        before: String('Rival old'.length),
        after: String('Rival new'.length),
        beforeTextId: rivalBefore.id,
        afterTextId: rivalAfter.id,
        capturedAt: addDays(utcToday(), -1),
      },
    });

    const ownRes = await api
      .get(`/apps/${primary.id}/changes/${ownEvent.id}/text`)
      .expect(200);
    expect(ownRes.body as ChangeTextComparison).toEqual({
      eventId: ownEvent.id,
      field: 'description',
      before: 'Old description text',
      after: 'New description text',
    });

    const afterOnlyRes = await api
      .get(`/apps/${primary.id}/changes/${afterOnlyEvent.id}/text`)
      .expect(200);
    expect(afterOnlyRes.body as ChangeTextComparison).toEqual({
      eventId: afterOnlyEvent.id,
      field: 'summary',
      before: null,
      after: 'First short text',
    });

    const rivalRes = await api
      .get(`/apps/${primary.id}/changes/${competitorEvent.id}/text`)
      .expect(200);
    expect(rivalRes.body as ChangeTextComparison).toEqual({
      eventId: competitorEvent.id,
      field: 'description',
      before: 'Rival old',
      after: 'Rival new',
    });
  });

  it('answers 404 for unknown events, unrelated apps, non-text fields, unlinked events and unknown apps', async () => {
    const otherWorkspace = 'ws_change_text_other';
    await prisma.workspace.upsert({
      where: { id: otherWorkspace },
      update: {},
      create: { id: otherWorkspace, name: 'Other' },
    });

    const primary = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '111',
        country: 'us',
        name: 'Mine',
      },
    });
    const competitor = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '222',
        country: 'us',
        name: 'Rival',
        isCompetitor: true,
        primaryAppId: primary.id,
      },
    });
    const unrelated = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '333',
        country: 'us',
        name: 'Other app',
      },
    });
    const foreignApp = await prisma.app.create({
      data: {
        workspaceId: otherWorkspace,
        store: Store.APP_STORE,
        storeAppId: '444',
        country: 'us',
        name: 'Foreign app',
      },
    });

    const [unrelatedBefore, unrelatedAfter, foreignAfter] = await Promise.all([
      seedText(unrelated.id, 'description', 'Unrelated before'),
      seedText(unrelated.id, 'description', 'Unrelated after'),
      seedText(foreignApp.id, 'description', 'Foreign after'),
    ]);

    const titleEvent = await prisma.changeEvent.create({
      data: {
        appId: primary.id,
        field: 'title',
        before: 'Old',
        after: 'New',
      },
    });
    const unlinkedTextEvent = await prisma.changeEvent.create({
      data: {
        appId: primary.id,
        field: 'description',
        before: '5',
        after: '5',
      },
    });
    const unrelatedEvent = await prisma.changeEvent.create({
      data: {
        appId: unrelated.id,
        field: 'description',
        before: '16',
        after: '16',
        beforeTextId: unrelatedBefore.id,
        afterTextId: unrelatedAfter.id,
      },
    });
    const foreignEvent = await prisma.changeEvent.create({
      data: {
        appId: foreignApp.id,
        field: 'description',
        before: null,
        after: '13',
        afterTextId: foreignAfter.id,
      },
    });
    const primaryEvent = await prisma.changeEvent.create({
      data: {
        appId: primary.id,
        field: 'summary',
        before: null,
        after: '5',
        afterTextId: (await seedText(primary.id, 'summary', 'Short')).id,
      },
    });

    await api.get(`/apps/${primary.id}/changes/missing_event/text`).expect(404);

    const nonTextRes = await api
      .get(`/apps/${primary.id}/changes/${titleEvent.id}/text`)
      .expect(404);
    expect((nonTextRes.body as ApiErrorEnvelope).statusCode).toBe(404);

    await api
      .get(`/apps/${primary.id}/changes/${unlinkedTextEvent.id}/text`)
      .expect(404);

    await api
      .get(`/apps/${primary.id}/changes/${unrelatedEvent.id}/text`)
      .expect(404);

    await api
      .get(`/apps/${primary.id}/changes/${foreignEvent.id}/text`)
      .expect(404);

    await api
      .get(`/apps/${competitor.id}/changes/${primaryEvent.id}/text`)
      .expect(404);

    await api
      .get(`/apps/missing_app/changes/${primaryEvent.id}/text`)
      .expect(404);

    await prisma.workspace.delete({ where: { id: otherWorkspace } });
  });

  it('marks timeline items with storedText for both and after and omits it otherwise', async () => {
    const primary = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '111',
        country: 'us',
        name: 'Mine',
      },
    });
    const [descBefore, descAfter, sumAfter] = await Promise.all([
      seedText(primary.id, 'description', 'Before text'),
      seedText(primary.id, 'description', 'After text'),
      seedText(primary.id, 'summary', 'Only after'),
    ]);

    await prisma.changeEvent.createMany({
      data: [
        {
          appId: primary.id,
          field: 'description',
          before: '11',
          after: '10',
          beforeTextId: descBefore.id,
          afterTextId: descAfter.id,
          capturedAt: addDays(utcToday(), -4),
        },
        {
          appId: primary.id,
          field: 'summary',
          before: null,
          after: '10',
          afterTextId: sumAfter.id,
          capturedAt: addDays(utcToday(), -3),
        },
        {
          appId: primary.id,
          field: 'description',
          before: '5',
          after: '6',
          capturedAt: addDays(utcToday(), -2),
        },
        {
          appId: primary.id,
          field: 'title',
          before: 'Old title',
          after: 'New title',
          capturedAt: addDays(utcToday(), -1),
        },
      ],
    });

    const res = await api.get(`/apps/${primary.id}/changes`).expect(200);
    const { events } = res.body as ChangeTimeline;

    expect(events).toHaveLength(4);
    expect(events[0].field).toBe('title');
    expect('storedText' in events[0]).toBe(false);
    expect(events[1].field).toBe('description');
    expect('storedText' in events[1]).toBe(false);
    expect(events[2]).toMatchObject({
      field: 'summary',
      storedText: 'after',
    });
    expect(events[3]).toMatchObject({
      field: 'description',
      storedText: 'both',
    });
  });

  it('stores listing texts on live refresh writes and serves them back through the comparison route', async () => {
    const primary = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.live',
        country: 'us',
        name: 'Live App',
      },
    });
    const changes = app.get(ChangesService);
    const workspace = app.get(WorkspaceContext);
    const base = {
      title: 'Live App',
      subtitle: null,
      summary: 'Initial summary',
      description: 'Initial description',
      version: '1.0.0',
      price: 0,
      screenshotsCount: 2,
      iconUrl: null,
      releaseNotes: null,
    };

    const detected = await workspace.run(DEFAULT_WORKSPACE_ID, () =>
      changes.recordRefresh(primary.id, base, {
        ...base,
        summary: 'Updated summary',
        description: 'Updated description',
      }),
    );
    expect(detected).toEqual([
      { field: 'summary', before: '15', after: '15' },
      { field: 'description', before: '19', after: '19' },
    ]);

    const timelineRes = await api
      .get(`/apps/${primary.id}/changes`)
      .expect(200);
    const { events } = timelineRes.body as ChangeTimeline;
    expect(events).toHaveLength(2);
    expect(events.every((event) => event.storedText === 'both')).toBe(true);

    const summaryComp = (
      await api
        .get(`/apps/${primary.id}/changes/${events[0].id}/text`)
        .expect(200)
    ).body as ChangeTextComparison;
    expect(summaryComp).toEqual({
      eventId: events[0].id,
      field: 'summary',
      before: 'Initial summary',
      after: 'Updated summary',
    });

    const descComp = (
      await api
        .get(`/apps/${primary.id}/changes/${events[1].id}/text`)
        .expect(200)
    ).body as ChangeTextComparison;
    expect(descComp).toEqual({
      eventId: events[1].id,
      field: 'description',
      before: 'Initial description',
      after: 'Updated description',
    });
  });
});
