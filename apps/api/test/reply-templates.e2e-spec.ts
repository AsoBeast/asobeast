import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import {
  ApiErrorEnvelope,
  REVIEW_REPLY_MAX_CHARS,
  REVIEW_REPLY_TEMPLATE_NAME_MAX,
  REVIEW_REPLY_TEMPLATES_MAX,
  ReviewReplyTemplate,
  ReviewReplyTemplateList,
} from '@asobeast/shared';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { seedApiToken, seedWorkspace } from './helpers/api-tokens';
import { elapse } from './helpers/held-query';
import { OWNER, ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, pauseQueues } from './obliterate-queues';

const PATH = '/review-reply-templates';
const BLOCKED_WAIT_MS = 5_000;
const THANKS = { name: 'Thanks', text: 'Hi {author}, thank you for {app}.' };

describe('Reply templates (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let owner: Awaited<ReturnType<typeof ownerAgent>>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await pauseQueues(app);

    prisma = testDb();
    await seedWorkspace(prisma, DEFAULT_WORKSPACE_ID, 'Default');
    owner = await ownerAgent(app);
  });

  beforeEach(() => prisma.reviewReplyTemplate.deleteMany());

  afterAll(async () => {
    await prisma.reviewReplyTemplate.deleteMany();
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const create = async (body: object): Promise<ReviewReplyTemplate> =>
    (await owner.post(PATH).send(body).expect(201)).body as ReviewReplyTemplate;

  const list = async (): Promise<ReviewReplyTemplate[]> =>
    ((await owner.get(PATH).expect(200)).body as ReviewReplyTemplateList)
      .templates;

  const sentences = (body: unknown): string =>
    [(body as ApiErrorEnvelope).message].flat().join('\n');

  const withRole = async <T>(role: string, run: () => Promise<T>) => {
    const account = { where: { email: OWNER.email } };
    await prisma.user.update({ ...account, data: { role } });
    try {
      return await run();
    } finally {
      await prisma.user.update({ ...account, data: { role: 'owner' } });
    }
  };

  const blockedQueries = async (): Promise<number> => {
    const [{ blocked }] = await prisma.$queryRaw<{ blocked: number }[]>`
      SELECT count(*)::int AS blocked FROM pg_stat_activity
      WHERE datname = current_database()
        AND cardinality(pg_blocking_pids(pid)) > 0`;
    return blocked;
  };

  const whileInsertsWait = async <T>(
    requests: number,
    send: () => Promise<T>,
  ): Promise<T> => {
    const { sent } = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`LOCK TABLE "ReviewReplyTemplate" IN SHARE MODE`;
        const sent = send();
        const giveUpAt = Date.now() + BLOCKED_WAIT_MS;
        while ((await blockedQueries()) < requests && Date.now() < giveUpAt) {
          await elapse(20);
        }
        return { sent };
      },
      { timeout: 2 * BLOCKED_WAIT_MS },
    );
    return sent;
  };

  it('keeps, lists by name, changes and deletes a template', async () => {
    const thanks = await create({
      name: '  Thanks ',
      text: '  Hi {author}, thank you for {app}.\n',
    });
    expect(thanks).toEqual({
      id: expect.any(String) as string,
      ...THANKS,
      store: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });
    const fixed = await create({
      name: 'Fixed',
      text: 'This works again after version {version}.',
      store: 'GOOGLE_PLAY',
    });
    expect(await list()).toEqual([fixed, thanks]);

    const response = await owner
      .patch(`${PATH}/${thanks.id}`)
      .send({ name: ' A thank you ' })
      .expect(200);
    const renamed = response.body as ReviewReplyTemplate;

    expect(renamed).toEqual({
      ...thanks,
      name: 'A thank you',
      updatedAt: renamed.updatedAt,
    });
    expect(Date.parse(renamed.updatedAt)).toBeGreaterThan(
      Date.parse(thanks.updatedAt),
    );
    expect(await list()).toEqual([renamed, fixed]);

    await owner.delete(`${PATH}/${fixed.id}`).expect(204);
    expect(await list()).toEqual([renamed]);
  });

  it('clears the store with null and leaves it without the key', async () => {
    const { id } = await create({ ...THANKS, store: 'APP_STORE' });

    const renamed = await owner
      .patch(`${PATH}/${id}`)
      .send({ name: 'Thank you' })
      .expect(200);
    expect(renamed.body).toMatchObject({ store: 'APP_STORE' });

    const cleared = await owner
      .patch(`${PATH}/${id}`)
      .send({ store: null })
      .expect(200);
    expect(cleared.body).toMatchObject({ name: 'Thank you', store: null });
  });

  it('shows a member the list and refuses their writes', async () => {
    const template = await create(THANKS);

    await withRole('member', async () => {
      expect(await list()).toEqual([template]);
      const refusals = [
        await owner.post(PATH).send({ name: 'Mine', text: 'Thanks' }),
        await owner.patch(`${PATH}/${template.id}`).send({ name: 'Mine' }),
        await owner.delete(`${PATH}/${template.id}`),
      ];
      for (const refusal of refusals) {
        expect(refusal.status).toBe(403);
        expect(sentences(refusal.body)).toBe(
          'Only the workspace owner can do this',
        );
      }
    });

    expect(await list()).toEqual([template]);
  });

  it.each(['read', 'write'])(
    "lets a %s token read and refuses a personal token's writes",
    async (scope) => {
      const template = await create(THANKS);
      const token = await seedApiToken(prisma, {
        seed: `replytemplates${scope}`,
        email: OWNER.email,
        workspaceId: DEFAULT_WORKSPACE_ID,
        role: 'owner',
        scope,
      });
      const bearer = (call: request.Test) =>
        call.set('Authorization', `Bearer ${token}`);
      const http = request(app.getHttpServer());

      const read = await bearer(http.get(PATH)).expect(200);
      expect(read.body).toEqual({ templates: [template] });

      await bearer(http.post(PATH))
        .send({ name: 'Mine', text: 'Thanks' })
        .expect(403);
      await bearer(http.patch(`${PATH}/${template.id}`))
        .send({ name: 'Mine' })
        .expect(403);
      await bearer(http.delete(`${PATH}/${template.id}`)).expect(403);

      expect(await list()).toEqual([template]);
    },
  );

  it('answers a signed out caller 401', async () => {
    const http = request(app.getHttpServer());
    await http.get(PATH).expect(401);
    await http.post(PATH).send(THANKS).expect(401);
    await http.patch(`${PATH}/any`).send({ name: 'Mine' }).expect(401);
    await http.delete(`${PATH}/any`).expect(401);
  });

  it.each([
    ['an empty name', { ...THANKS, name: '  ' }, 'name'],
    [
      'a name that is too long',
      { ...THANKS, name: 'n'.repeat(REVIEW_REPLY_TEMPLATE_NAME_MAX + 1) },
      'name',
    ],
    ['no name', { text: 'Thanks' }, 'name'],
    ['an empty text', { ...THANKS, text: ' \n ' }, 'text'],
    ['a text that is not text', { ...THANKS, text: 42 }, 'text'],
    [
      'a text that is too long',
      { ...THANKS, text: 't'.repeat(REVIEW_REPLY_MAX_CHARS + 1) },
      'A template can have at most 2000 characters',
    ],
    [
      'an unknown variable',
      { ...THANKS, text: 'Hi {name}, from {team}' },
      '{name} is not a variable. Use {author}, {app} or {version}.',
    ],
    [
      'a variable in the wrong case',
      { ...THANKS, text: 'Hi {Author}' },
      '{Author} is not a variable. Use {author}, {app} or {version}.',
    ],
    ['an unknown store', { ...THANKS, store: 'AMAZON' }, 'store'],
  ])('refuses %s', async (_case, body, sentence) => {
    const response = await owner.post(PATH).send(body).expect(400);

    expect(sentences(response.body)).toContain(sentence);
    expect(await list()).toEqual([]);
  });

  it.each([
    ['a null name', { name: null }, 'name'],
    ['a null text', { text: null }, 'text'],
    ['an empty name', { name: ' ' }, 'name'],
    [
      'an unknown variable',
      { text: 'Hi { author }' },
      '{ author } is not a variable. Use {author}, {app} or {version}.',
    ],
    ['an empty update', {}, 'Send a name, a text or a store'],
  ])('refuses an update with %s', async (_case, body, sentence) => {
    const template = await create(THANKS);

    const response = await owner
      .patch(`${PATH}/${template.id}`)
      .send(body)
      .expect(400);

    expect(sentences(response.body)).toContain(sentence);
    expect(await list()).toEqual([template]);
  });

  it('accepts the longest name and counts an emoji once', async () => {
    const longest = {
      name: '🎉'.repeat(REVIEW_REPLY_TEMPLATE_NAME_MAX),
      text: '🎉'.repeat(REVIEW_REPLY_MAX_CHARS),
    };

    expect(await create(longest)).toMatchObject(longest);
  });

  it('refuses a name in use, also on a rename', async () => {
    const thanks = await create(THANKS);
    const sorry = await create({ name: 'Sorry', text: 'Sorry about that.' });

    const refusals = [
      await owner.post(PATH).send({ ...THANKS, text: 'Another text' }),
      await owner.patch(`${PATH}/${sorry.id}`).send({ name: THANKS.name }),
    ];

    for (const refusal of refusals) {
      expect(refusal.status).toBe(409);
      expect(sentences(refusal.body)).toBe(
        'A template with that name already exists',
      );
    }
    expect(await list()).toEqual([sorry, thanks]);
  });

  it('keeps a template under its own name', async () => {
    const { id } = await create(THANKS);

    await owner
      .patch(`${PATH}/${id}`)
      .send({ name: THANKS.name, text: 'Thank you!' })
      .expect(200);
  });

  it('two creates at once stop at the limit', async () => {
    await prisma.reviewReplyTemplate.createMany({
      data: Array.from(
        { length: REVIEW_REPLY_TEMPLATES_MAX - 1 },
        (_, index) => ({
          workspaceId: DEFAULT_WORKSPACE_ID,
          name: `Template ${index}`,
          text: 'Thank you!',
        }),
      ),
    });

    const answers = await whileInsertsWait(2, () =>
      Promise.all(
        ['First', 'Second'].map((name) =>
          owner.post(PATH).send({ name, text: 'Thank you!' }),
        ),
      ),
    );

    expect(answers.map(({ status }) => status).sort()).toEqual([201, 403]);
    expect(sentences(answers.find(({ status }) => status === 403)?.body)).toBe(
      'A workspace can have at most 50 reply templates',
    );
    expect(await list()).toHaveLength(REVIEW_REPLY_TEMPLATES_MAX);
  });

  it('answers 404 for a template that is gone', async () => {
    const { id } = await create(THANKS);
    await owner.delete(`${PATH}/${id}`).expect(204);

    const answers = [
      await owner.patch(`${PATH}/${id}`).send({ name: 'Mine' }),
      await owner.delete(`${PATH}/${id}`),
    ];

    for (const answer of answers) {
      expect(answer.status).toBe(404);
      expect(sentences(answer.body)).toBe(`Reply template ${id} not found`);
    }
  });
});
