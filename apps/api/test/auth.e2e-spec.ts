import './helpers/enable-auth';
import * as argon2 from 'argon2';
import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';
import {
  ApiErrorEnvelope,
  ApiTokenCreated,
  ApiTokenItem,
  AuthUser,
  LOCALE_HEADER,
  PASSWORD_RULE,
  WorkspaceInviteCreated,
  WorkspaceTeam,
} from '@asobeast/shared';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { testDb } from './helpers/test-db';
import {
  clearRateLimitCounters,
  obliterateQueues,
  pauseQueues,
} from './obliterate-queues';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { HIDDEN_CHARACTER_MESSAGE } from '../src/auth/dto/mail-address.decorator';
import { describeWait } from '../src/auth/rate-limit/describe-wait';
import { restoreAuthEnv } from './helpers/auth-env';

const BLANK_PASSWORD = ' '.repeat(10);

function sessionCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = raw?.find((entry) => entry.startsWith('asobeast_session='));
  if (!cookie) throw new Error('no session cookie set');
  return cookie.split(';')[0];
}

describe('Auth (enabled, self-hosted)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication<App>();
    app.use(cookieParser());
    await app.init();
    await pauseQueues(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  });

  beforeEach(async () => {
    await clearRateLimitCounters(app);
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "WorkspaceInvite" RESTART IDENTITY CASCADE',
    );
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User" RESTART IDENTITY CASCADE',
    );
  });

  const registerOwner = async (): Promise<string> => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'owner@example.com', password: 'supersecret1' })
      .expect(201);
    return sessionCookie(register);
  };

  const inviteMember = async (
    cookie: string,
    email: string,
  ): Promise<WorkspaceInviteCreated> => {
    const invited = await request(app.getHttpServer())
      .post('/workspace/invites')
      .set('Cookie', cookie)
      .send({ email })
      .expect(201);
    return invited.body as WorkspaceInviteCreated;
  };

  const tokenOf = (invite: WorkspaceInviteCreated): string =>
    new URLSearchParams(invite.acceptPath.split('?')[1]).get('token') ?? '';

  it('invites a member who joins the same workspace', async () => {
    const cookie = await registerOwner();
    const invite = await inviteMember(cookie, 'Teammate@Example.com');
    expect(invite.email).toBe('teammate@example.com');
    expect(invite.delivered).toBe(false);

    const accepted = await request(app.getHttpServer())
      .post('/workspace/invites/accept')
      .send({ token: tokenOf(invite), password: 'anothersecret1' })
      .expect(201);
    const member = accepted.body as AuthUser;
    expect(member.email).toBe('teammate@example.com');
    expect(member.role).toBe('member');
    expect(member.platformOperator).toBe(false);

    const rows = await prisma.user.findMany({ select: { workspaceId: true } });
    expect(new Set(rows.map((row) => row.workspaceId)).size).toBe(1);

    const team = await request(app.getHttpServer())
      .get('/workspace/team')
      .set('Cookie', cookie)
      .expect(200);
    expect((team.body as WorkspaceTeam).members).toHaveLength(2);
    expect((team.body as WorkspaceTeam).invites).toEqual([]);
  });

  it('refuses a token that was already spent', async () => {
    const cookie = await registerOwner();
    const invite = await inviteMember(cookie, 'once@example.com');
    const accept = () =>
      request(app.getHttpServer())
        .post('/workspace/invites/accept')
        .send({ token: tokenOf(invite), password: 'anothersecret1' });

    await accept().expect(201);
    await accept().expect(404);
  });

  it('refuses a signed-in caller without spending the invitation', async () => {
    const cookie = await registerOwner();
    const invite = await inviteMember(cookie, 'joiner@example.com');

    await request(app.getHttpServer())
      .post('/workspace/invites/accept')
      .set('Cookie', cookie)
      .send({ token: tokenOf(invite), password: 'anothersecret1' })
      .expect(409);

    await expect(
      prisma.workspaceInvite.count({ where: { id: invite.id } }),
    ).resolves.toBe(1);
    await expect(
      prisma.user.count({ where: { email: 'joiner@example.com' } }),
    ).resolves.toBe(0);

    await request(app.getHttpServer())
      .post('/workspace/invites/accept')
      .send({ token: tokenOf(invite), password: 'anothersecret1' })
      .expect(201);
  });

  it('refuses an expired invitation', async () => {
    const cookie = await registerOwner();
    const invite = await inviteMember(cookie, 'late@example.com');
    await prisma.workspaceInvite.update({
      where: { id: invite.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await request(app.getHttpServer())
      .post('/workspace/invites/accept')
      .send({ token: tokenOf(invite), password: 'anothersecret1' })
      .expect(404);
  });

  it('ends the sessions of a member the owner removes', async () => {
    const cookie = await registerOwner();
    const invite = await inviteMember(cookie, 'leaver@example.com');
    const accepted = await request(app.getHttpServer())
      .post('/workspace/invites/accept')
      .send({ token: tokenOf(invite), password: 'anothersecret1' })
      .expect(201);
    const memberCookie = sessionCookie(accepted);
    const memberId = (accepted.body as AuthUser).id;
    await expect(
      prisma.session.count({ where: { userId: memberId } }),
    ).resolves.toBe(1);

    await request(app.getHttpServer())
      .delete(`/workspace/members/${memberId}`)
      .set('Cookie', cookie)
      .expect(204);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', memberCookie)
      .expect(401);
    await expect(
      prisma.session.count({ where: { userId: memberId } }),
    ).resolves.toBe(0);
  });

  it('keeps invitations and member removal to the owner', async () => {
    const cookie = await registerOwner();
    const invite = await inviteMember(cookie, 'member@example.com');
    const accepted = await request(app.getHttpServer())
      .post('/workspace/invites/accept')
      .send({ token: tokenOf(invite), password: 'anothersecret1' })
      .expect(201);
    const memberCookie = sessionCookie(accepted);
    const memberId = (accepted.body as AuthUser).id;

    await request(app.getHttpServer())
      .post('/workspace/invites')
      .set('Cookie', memberCookie)
      .send({ email: 'another@example.com' })
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/workspace/members/${memberId}`)
      .set('Cookie', memberCookie)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/workspace/members/${memberId}`)
      .set('Cookie', cookie)
      .expect(204);

    await expect(prisma.user.count()).resolves.toBe(1);
  });

  it('records no terms acceptance on an instance without billing', async () => {
    await registerOwner();

    await expect(
      prisma.user.findUniqueOrThrow({ where: { email: 'owner@example.com' } }),
    ).resolves.toMatchObject({ termsAcceptedAt: null, termsVersion: null });
  });

  it('refuses to remove the owner and revokes a pending invitation', async () => {
    const cookie = await registerOwner();
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: 'owner@example.com' },
      select: { id: true },
    });

    await request(app.getHttpServer())
      .delete(`/workspace/members/${owner.id}`)
      .set('Cookie', cookie)
      .expect(403);

    const invite = await inviteMember(cookie, 'revoked@example.com');
    await request(app.getHttpServer())
      .delete(`/workspace/invites/${invite.id}`)
      .set('Cookie', cookie)
      .expect(204);

    await expect(prisma.workspaceInvite.count()).resolves.toBe(0);
  });

  it('refuses to accept an invitation with a whitespace-only password', async () => {
    const cookie = await registerOwner();
    const invite = await inviteMember(cookie, 'blank@example.com');

    const refused = await request(app.getHttpServer())
      .post('/workspace/invites/accept')
      .send({ token: tokenOf(invite), password: BLANK_PASSWORD })
      .expect(400);
    expect((refused.body as ApiErrorEnvelope).message).toBe(PASSWORD_RULE);

    await expect(
      prisma.user.count({ where: { email: 'blank@example.com' } }),
    ).resolves.toBe(0);
  });

  it('refuses to invite an email that already has an account', async () => {
    const cookie = await registerOwner();

    await request(app.getHttpServer())
      .post('/workspace/invites')
      .set('Cookie', cookie)
      .send({ email: 'owner@example.com' })
      .expect(409);
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User" RESTART IDENTITY CASCADE',
    );
    await obliterateQueues(app);
    await app.close();
    restoreAuthEnv();
    await prisma.$disconnect();
  });

  it('bootstraps the first account, sets a cookie and resolves me', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'Owner@Example.com', password: 'supersecret1' })
      .expect(201);
    const created = register.body as AuthUser;
    expect(created.email).toBe('owner@example.com');
    expect(created.role).toBe('owner');
    expect(created.entitled).toBe(true);
    expect(created.platformOperator).toBe(true);

    const cookie = sessionCookie(register);
    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200);
    expect((me.body as AuthUser).email).toBe('owner@example.com');

    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: 'owner@example.com' },
      select: { workspaceId: true },
    });
    expect(owner.workspaceId).toBe(DEFAULT_WORKSPACE_ID);
  });

  it('remembers the locale a person signed up in', async () => {
    const registered = await request(app.getHttpServer())
      .post('/auth/register')
      .set(LOCALE_HEADER, 'en-XA')
      .send({ email: 'owner@example.com', password: 'supersecret1' })
      .expect(201);
    expect((registered.body as AuthUser).locale).toBe('en-XA');

    const cookie = sessionCookie(registered);
    const created = await request(app.getHttpServer())
      .post('/auth/tokens')
      .set('Cookie', cookie)
      .send({ name: 'ci' })
      .expect(201);
    const { token } = created.body as ApiTokenCreated;

    const bySession = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200);
    const byToken = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect((bySession.body as AuthUser).locale).toBe('en-XA');
    expect((byToken.body as AuthUser).locale).toBe('en-XA');
  });

  describe('time preferences', () => {
    const patch = (cookie: string, body: object) =>
      request(app.getHttpServer())
        .patch('/auth/me/preferences')
        .set('Cookie', cookie)
        .send(body);

    const me = async (cookie: string): Promise<AuthUser> =>
      (
        await request(app.getHttpServer())
          .get('/auth/me')
          .set('Cookie', cookie)
          .expect(200)
      ).body as AuthUser;

    const stored = () =>
      prisma.user.findUniqueOrThrow({
        where: { email: 'owner@example.com' },
        select: { timeZone: true, clockFormat: true },
      });

    it('starts on automatic for a new account', async () => {
      const cookie = await registerOwner();

      expect(await me(cookie)).toMatchObject({
        timeZone: null,
        clockFormat: null,
      });
    });

    it('stores, keeps and clears each choice on its own', async () => {
      const cookie = await registerOwner();

      const both = await patch(cookie, {
        timeZone: 'Europe/Warsaw',
        clockFormat: '24h',
      }).expect(200);
      expect(both.body as AuthUser).toMatchObject({
        timeZone: 'Europe/Warsaw',
        clockFormat: '24h',
      });
      expect(await me(cookie)).toMatchObject({
        timeZone: 'Europe/Warsaw',
        clockFormat: '24h',
      });

      await patch(cookie, { clockFormat: '12h' }).expect(200);
      expect(await me(cookie)).toMatchObject({
        timeZone: 'Europe/Warsaw',
        clockFormat: '12h',
      });

      await patch(cookie, { timeZone: null }).expect(200);
      expect(await me(cookie)).toMatchObject({
        timeZone: null,
        clockFormat: '12h',
      });

      await patch(cookie, { clockFormat: null }).expect(200);
      expect(await me(cookie)).toMatchObject({
        timeZone: null,
        clockFormat: null,
      });
    });

    it.each([
      ['UTC', 'UTC'],
      ['utc', 'UTC'],
      ['Asia/Calcutta', 'Asia/Kolkata'],
    ])('stores %s as %s', async (sent, timeZone) => {
      const cookie = await registerOwner();

      await patch(cookie, { timeZone: sent }).expect(200);

      await expect(stored()).resolves.toMatchObject({ timeZone });
      expect((await me(cookie)).timeZone).toBe(timeZone);
    });

    it('stores a zone in its own letter case', async () => {
      const cookie = await registerOwner();

      await patch(cookie, { timeZone: 'europe/warsaw' }).expect(200);

      await expect(stored()).resolves.toMatchObject({
        timeZone: 'Europe/Warsaw',
      });
    });

    it('answers the unchanged account to an empty request', async () => {
      const cookie = await registerOwner();
      await patch(cookie, { timeZone: 'UTC' }).expect(200);

      const answer = await patch(cookie, {}).expect(200);

      expect(answer.body as AuthUser).toEqual(await me(cookie));
    });

    it.each<[string, object]>([
      ['an unknown zone', { timeZone: 'Mars/Olympus' }],
      ['an abbreviation', { timeZone: 'EST' }],
      ['an empty zone', { timeZone: '' }],
      ['a number', { timeZone: 42 }],
      ['an overlong zone', { timeZone: `Europe/${'x'.repeat(58)}` }],
      ['a clock without its unit', { clockFormat: '24' }],
      ['an engine hour cycle', { clockFormat: 'h23' }],
      ['the interface language', { locale: 'en' }],
      ['a key the route does not know', { theme: 'dark' }],
    ])('refuses %s and stores nothing', async (_case, body) => {
      const cookie = await registerOwner();

      await patch(cookie, body).expect(400);

      await expect(stored()).resolves.toEqual({
        timeZone: null,
        clockFormat: null,
      });
    });

    it('lets only a session change them, and a token read them', async () => {
      const cookie = await registerOwner();
      const created = await request(app.getHttpServer())
        .post('/auth/tokens')
        .set('Cookie', cookie)
        .send({ name: 'ci' })
        .expect(201);
      const bearer = `Bearer ${(created.body as ApiTokenCreated).token}`;

      await request(app.getHttpServer())
        .patch('/auth/me/preferences')
        .set('Authorization', bearer)
        .send({ timeZone: 'UTC' })
        .expect(403);
      await request(app.getHttpServer())
        .patch('/auth/me/preferences')
        .send({ timeZone: 'UTC' })
        .expect(401);
      await expect(stored()).resolves.toMatchObject({ timeZone: null });

      await patch(cookie, {
        timeZone: 'Europe/Warsaw',
        clockFormat: '24h',
      }).expect(200);
      const byToken = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', bearer)
        .expect(200);
      expect(byToken.body as AuthUser).toMatchObject({
        timeZone: 'Europe/Warsaw',
        clockFormat: '24h',
      });
    });

    it('keeps the session that changed them', async () => {
      const cookie = await registerOwner();

      const answer = await patch(cookie, { timeZone: 'UTC' }).expect(200);

      expect(answer.headers['set-cookie']).toBeUndefined();
      expect((await me(cookie)).timeZone).toBe('UTC');
    });

    it('refuses an eleventh change within a minute and says how long to wait', async () => {
      const cookie = await registerOwner();
      const statuses: number[] = [];
      let refused: request.Response | undefined;
      for (let i = 0; i < 11; i += 1) {
        const res = await patch(cookie, {
          clockFormat: i % 2 === 0 ? '24h' : '12h',
        });
        statuses.push(res.status);
        refused = res;
      }

      expect(statuses).toEqual([...Array<number>(10).fill(200), 429]);
      expect(Number(refused?.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('answers them from login and password change', async () => {
      const cookie = await registerOwner();
      await patch(cookie, {
        timeZone: 'Europe/Warsaw',
        clockFormat: '24h',
      }).expect(200);
      const choice = { timeZone: 'Europe/Warsaw', clockFormat: '24h' };

      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'owner@example.com', password: 'supersecret1' })
        .expect(200);
      expect(login.body as AuthUser).toMatchObject(choice);

      const changed = await request(app.getHttpServer())
        .post('/auth/password')
        .set('Cookie', sessionCookie(login))
        .send({ current: 'supersecret1', next: 'supersecret2' })
        .expect(200);
      expect(changed.body as AuthUser).toMatchObject(choice);
    });

    it('reads a stored zone this runtime no longer knows as automatic', async () => {
      const cookie = await registerOwner();
      await prisma.user.update({
        where: { email: 'owner@example.com' },
        data: { timeZone: 'Mars/Olympus', clockFormat: 'h23' },
      });

      expect(await me(cookie)).toMatchObject({
        timeZone: null,
        clockFormat: null,
      });
    });
  });

  it.each<[string, Record<string, string>]>([
    ['nobody asks for one', {}],
    ['only the browser names one', { 'Accept-Language': 'zh-CN,zh;q=0.9' }],
    ['the one asked for is not released', { [LOCALE_HEADER]: 'zh-CN' }],
    [
      'a script with a token asks for one',
      { [LOCALE_HEADER]: 'en-XA', Authorization: 'Bearer asob_script' },
    ],
  ])('stores no locale when %s', async (_case, headers) => {
    const registered = await request(app.getHttpServer())
      .post('/auth/register')
      .set(headers)
      .send({ email: 'owner@example.com', password: 'supersecret1' })
      .expect(201);

    expect((registered.body as AuthUser).locale).toBeNull();
    await expect(
      prisma.user.findUniqueOrThrow({
        where: { email: 'owner@example.com' },
      }),
    ).resolves.toMatchObject({ locale: null });
  });

  it('remembers English a person chose, apart from choosing nothing', async () => {
    const registered = await request(app.getHttpServer())
      .post('/auth/register')
      .set(LOCALE_HEADER, 'en')
      .send({ email: 'owner@example.com', password: 'supersecret1' })
      .expect(201);

    expect((registered.body as AuthUser).locale).toBe('en');
    await expect(
      prisma.user.findUniqueOrThrow({
        where: { email: 'owner@example.com' },
      }),
    ).resolves.toMatchObject({ locale: 'en' });
  });

  it('remembers the locale an invited member joined in', async () => {
    const owner = await registerOwner();
    const invite = await inviteMember(owner, 'joiner@example.com');

    const accepted = await request(app.getHttpServer())
      .post('/workspace/invites/accept')
      .set(LOCALE_HEADER, 'en-XA')
      .send({ token: tokenOf(invite), password: 'anothersecret1' })
      .expect(201);

    expect((accepted.body as AuthUser).locale).toBe('en-XA');
  });

  it('answers no choice for a stored locale it no longer speaks', async () => {
    const cookie = await registerOwner();
    await prisma.user.update({
      where: { email: 'owner@example.com' },
      data: { locale: 'xx' },
    });

    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200);

    expect((me.body as AuthUser).locale).toBeNull();
  });

  it('tells a suspended workspace that it is suspended and why', async () => {
    await registerOwner();
    const tenant = await prisma.workspace.create({
      data: { name: 'Suspended tenant' },
    });
    await prisma.user.create({
      data: {
        email: 'tenant@example.com',
        passwordHash: await argon2.hash('supersecret1'),
        workspaceId: tenant.id,
      },
    });
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'tenant@example.com', password: 'supersecret1' })
      .expect(200);
    const cookie = sessionCookie(login);
    const read = async (): Promise<AuthUser> =>
      (
        await request(app.getHttpServer())
          .get('/auth/me')
          .set('Cookie', cookie)
          .expect(200)
      ).body as AuthUser;

    await expect(read()).resolves.toMatchObject({
      suspendedAt: null,
      suspendedReason: null,
    });

    await prisma.workspace.update({
      where: { id: tenant.id },
      data: {
        suspendedAt: new Date('2026-10-01T10:00:00Z'),
        suspendedReason: 'scraping the service',
      },
    });

    await expect(read()).resolves.toMatchObject({
      suspendedAt: '2026-10-01T10:00:00.000Z',
      suspendedReason: 'scraping the service',
    });
  });

  it('closes registration after the first user', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'first@example.com', password: 'supersecret1' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'second@example.com', password: 'supersecret1' })
      .expect(403);
  });

  it('returns a uniform 401 for a wrong password', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'login@example.com', password: 'supersecret1' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'login@example.com', password: 'wrongpassword' })
      .expect(401);
  });

  it('logout ends the session on the server, so the replayed cookie is unauthorized', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'logout@example.com', password: 'supersecret1' })
      .expect(201);
    const cookie = sessionCookie(register);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200);

    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', cookie)
      .expect(204);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(401);
    await request(app.getHttpServer())
      .get('/apps')
      .set('Cookie', cookie)
      .expect(401);
    const status = await request(app.getHttpServer())
      .get('/auth/status')
      .set('Cookie', cookie)
      .expect(200);
    expect((status.body as { authenticated: boolean }).authenticated).toBe(
      false,
    );
  });

  it('logout ends only the session it was sent with', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'devices@example.com', password: 'supersecret1' })
      .expect(201);
    const signIn = () =>
      request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'devices@example.com', password: 'supersecret1' })
        .expect(200)
        .then(sessionCookie);
    const laptop = await signIn();
    const phone = await signIn();

    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', laptop)
      .expect(204);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', laptop)
      .expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', phone)
      .expect(200);
    await expect(
      prisma.session.count({
        where: { user: { email: 'devices@example.com' } },
      }),
    ).resolves.toBe(2);
  });

  it('logout through a personal token ends no session', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'agent@example.com', password: 'supersecret1' })
      .expect(201);
    const cookie = sessionCookie(register);
    const minted = await request(app.getHttpServer())
      .post('/auth/tokens')
      .set('Cookie', cookie)
      .send({ name: 'agent', scope: 'write' })
      .expect(201);
    const { token } = minted.body as ApiTokenCreated;

    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .expect(204);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200);
  });

  it('a password change leaves one session row, the one it just issued', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'sweep@example.com', password: 'supersecret1' })
      .expect(201);
    const first = sessionCookie(register);
    const second = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'sweep@example.com', password: 'supersecret1' })
      .expect(200)
      .then(sessionCookie);

    const changed = await request(app.getHttpServer())
      .post('/auth/password')
      .set('Cookie', first)
      .send({ current: 'supersecret1', next: 'brandnewsecret1' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', second)
      .expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', sessionCookie(changed))
      .expect(200);
    await expect(
      prisma.session.count({ where: { user: { email: 'sweep@example.com' } } }),
    ).resolves.toBe(1);
  });

  it('changes the password and resets other sessions', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'change@example.com', password: 'supersecret1' })
      .expect(201);
    const oldCookie = sessionCookie(register);

    await request(app.getHttpServer())
      .post('/auth/password')
      .set('Cookie', oldCookie)
      .send({ current: 'wrongpassword', next: 'brandnewsecret1' })
      .expect(401);

    const changed = await request(app.getHttpServer())
      .post('/auth/password')
      .set('Cookie', oldCookie)
      .send({ current: 'supersecret1', next: 'brandnewsecret1' })
      .expect(200);
    const newCookie = sessionCookie(changed);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', oldCookie)
      .expect(401);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', newCookie)
      .expect(200);
  });

  it('revokes every personal api token when the password is changed', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'rotate@example.com', password: 'supersecret1' })
      .expect(201);
    const cookie = sessionCookie(register);
    const minted = await request(app.getHttpServer())
      .post('/auth/tokens')
      .set('Cookie', cookie)
      .send({ name: 'agent', scope: 'write' })
      .expect(201);
    const { token } = minted.body as ApiTokenCreated;
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const changed = await request(app.getHttpServer())
      .post('/auth/password')
      .set('Cookie', cookie)
      .send({ current: 'supersecret1', next: 'brandnewsecret1' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
    const remaining = await request(app.getHttpServer())
      .get('/auth/tokens')
      .set('Cookie', sessionCookie(changed))
      .expect(200);
    expect(remaining.body).toEqual([]);
  });

  it.each([
    ['before the @', 'per\u200bson@example.com'],
    ['inside the domain', 'person@exa\u200bmple.com'],
    ['after the last letter', 'person@example.com\u200b'],
  ])(
    'refuses to register an address with an invisible character %s',
    async (_place, email) => {
      const workspaces = await prisma.workspace.count();

      const refused = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email, password: 'supersecret1' })
        .expect(400);

      expect((refused.body as ApiErrorEnvelope).message).toBe(
        HIDDEN_CHARACTER_MESSAGE,
      );
      await expect(prisma.user.count()).resolves.toBe(0);
      await expect(prisma.workspace.count()).resolves.toBe(workspaces);
    },
  );

  it('refuses to invite an address with an invisible character', async () => {
    const cookie = await registerOwner();

    const refused = await request(app.getHttpServer())
      .post('/workspace/invites')
      .set('Cookie', cookie)
      .send({ email: 'team\u200bmate@example.com' })
      .expect(400);

    expect((refused.body as ApiErrorEnvelope).message).toBe(
      HIDDEN_CHARACTER_MESSAGE,
    );
    await expect(prisma.workspaceInvite.count()).resolves.toBe(0);
  });

  it('signs in an account that already has an invisible character in its address', async () => {
    const email = 'per\u200bson@example.com';
    await prisma.user.create({
      data: {
        email,
        passwordHash: await argon2.hash('supersecret1'),
        role: 'owner',
        workspaceId: DEFAULT_WORKSPACE_ID,
      },
    });

    const signedIn = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'supersecret1' })
      .expect(200);

    expect(signedIn.body).toMatchObject({ email });
  });

  it('refuses to register with a whitespace-only password', async () => {
    const refused = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'spaces@example.com', password: BLANK_PASSWORD })
      .expect(400);
    expect((refused.body as ApiErrorEnvelope).message).toBe(PASSWORD_RULE);

    await expect(prisma.user.count()).resolves.toBe(0);
  });

  it('still refuses a password shorter than ten characters', async () => {
    const refused = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'short@example.com', password: '123456789' })
      .expect(400);

    expect((refused.body as ApiErrorEnvelope).message).toContain(
      'password must be longer than or equal to 10 characters',
    );
  });

  it('accepts a passphrase with spaces inside it', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'phrase@example.com', password: 'correct horse' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'phrase@example.com', password: 'correct horse' })
      .expect(200);
  });

  it('refuses to change the password to one that is only whitespace', async () => {
    const cookie = sessionCookie(
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email: 'blankchange@example.com', password: 'supersecret1' })
        .expect(201),
    );

    const refused = await request(app.getHttpServer())
      .post('/auth/password')
      .set('Cookie', cookie)
      .send({ current: 'supersecret1', next: `${BLANK_PASSWORD}\t` })
      .expect(400);
    expect((refused.body as ApiErrorEnvelope).message).toBe(PASSWORD_RULE);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'blankchange@example.com', password: 'supersecret1' })
      .expect(200);
  });

  it('answers a whitespace-only sign in with the uniform 401', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'blanklogin@example.com', password: 'supersecret1' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'blanklogin@example.com', password: BLANK_PASSWORD })
      .expect(401);
  });

  it('keeps an account that already holds a whitespace password able to sign in and change it', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'legacy@example.com', password: 'supersecret1' })
      .expect(201);
    await prisma.user.update({
      where: { email: 'legacy@example.com' },
      data: { passwordHash: await argon2.hash(BLANK_PASSWORD) },
    });

    const signedIn = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'legacy@example.com', password: BLANK_PASSWORD })
      .expect(200);

    await request(app.getHttpServer())
      .post('/auth/password')
      .set('Cookie', sessionCookie(signedIn))
      .send({ current: BLANK_PASSWORD, next: 'correct horse' })
      .expect(200);
  });

  it('creates, uses and revokes a personal api token', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'token@example.com', password: 'supersecret1' })
      .expect(201);
    const cookie = sessionCookie(register);

    const create = await request(app.getHttpServer())
      .post('/auth/tokens')
      .set('Cookie', cookie)
      .send({ name: 'ci' })
      .expect(201);
    const created = create.body as ApiTokenCreated;
    expect(created.token).toMatch(/^asob_[0-9a-f]{48}$/);
    expect(created.prefix).toBe(created.token.slice(0, 12));

    const list = await request(app.getHttpServer())
      .get('/auth/tokens')
      .set('Cookie', cookie)
      .expect(200);
    const items = list.body as ApiTokenItem[];
    expect(items).toHaveLength(1);
    expect(items[0]).not.toHaveProperty('tokenHash');
    expect(items[0]).not.toHaveProperty('token');

    await request(app.getHttpServer())
      .get('/apps')
      .set('Authorization', `Bearer ${created.token}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/auth/tokens/${created.id}`)
      .set('Cookie', cookie)
      .expect(204);

    await request(app.getHttpServer())
      .get('/apps')
      .set('Authorization', `Bearer ${created.token}`)
      .expect(401);
  });

  it('mints a read-only token by default and refuses writes with it', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'scoped@example.com', password: 'supersecret1' })
      .expect(201);
    const cookie = sessionCookie(register);

    const create = await request(app.getHttpServer())
      .post('/auth/tokens')
      .set('Cookie', cookie)
      .send({ name: 'agent' })
      .expect(201);
    const created = create.body as ApiTokenCreated;
    expect(created.scope).toBe('read');
    expect(created.expiresAt).toBeNull();

    await request(app.getHttpServer())
      .get('/apps')
      .set('Authorization', `Bearer ${created.token}`)
      .expect(200);

    const refused = await request(app.getHttpServer())
      .post('/apps')
      .set('Authorization', `Bearer ${created.token}`)
      .send({ url: 'https://apps.apple.com/us/app/thing/id123' })
      .expect(403);
    expect((refused.body as ApiErrorEnvelope).message).toContain('read-only');
  });

  it('lets a write-scoped token change things and counts its usage', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'writescope@example.com', password: 'supersecret1' })
      .expect(201);
    const cookie = sessionCookie(register);

    const create = await request(app.getHttpServer())
      .post('/auth/tokens')
      .set('Cookie', cookie)
      .send({ name: 'deploy', scope: 'write', expiresInDays: 30 })
      .expect(201);
    const created = create.body as ApiTokenCreated;
    expect(created.scope).toBe('write');
    expect(created.expiresAt).not.toBeNull();

    await request(app.getHttpServer())
      .delete('/apps/missing')
      .set('Authorization', `Bearer ${created.token}`)
      .expect(404);

    const list = await request(app.getHttpServer())
      .get('/auth/tokens')
      .set('Cookie', cookie)
      .expect(200);
    const [item] = list.body as ApiTokenItem[];
    expect(item.usageCount).toBe(1);
    expect(item.expired).toBe(false);
  });

  it('counts every one of many requests at once and refuses the token once revoked', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'parallel@example.com', password: 'supersecret1' })
      .expect(201);
    const cookie = sessionCookie(register);
    const created = await request(app.getHttpServer())
      .post('/auth/tokens')
      .set('Cookie', cookie)
      .send({ name: 'parallel' })
      .expect(201);
    const { id, token } = created.body as ApiTokenCreated;
    const readWithToken = () =>
      request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`);

    const answers = await Promise.all(
      Array.from({ length: 25 }, readWithToken),
    );

    expect(answers.map(({ status }) => status)).toEqual(Array(25).fill(200));
    const list = await request(app.getHttpServer())
      .get('/auth/tokens')
      .set('Cookie', cookie)
      .expect(200);
    expect((list.body as ApiTokenItem[])[0].usageCount).toBe(25);

    await request(app.getHttpServer())
      .delete(`/auth/tokens/${id}`)
      .set('Cookie', cookie)
      .expect(204);
    await readWithToken().expect(401);
  });

  it('stops accepting a token once it has expired', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'expiring@example.com', password: 'supersecret1' })
      .expect(201);
    const cookie = sessionCookie(register);

    const create = await request(app.getHttpServer())
      .post('/auth/tokens')
      .set('Cookie', cookie)
      .send({ name: 'short lived', expiresInDays: 1 })
      .expect(201);
    const created = create.body as ApiTokenCreated;

    await prisma.apiToken.update({
      where: { id: created.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await request(app.getHttpServer())
      .get('/apps')
      .set('Authorization', `Bearer ${created.token}`)
      .expect(401);

    const list = await request(app.getHttpServer())
      .get('/auth/tokens')
      .set('Cookie', cookie)
      .expect(200);
    expect((list.body as ApiTokenItem[])[0].expired).toBe(true);
  });

  it('refuses an expiry beyond a year', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'forever@example.com', password: 'supersecret1' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/tokens')
      .set('Cookie', sessionCookie(register))
      .send({ name: 'too long', expiresInDays: 400 })
      .expect(400);
  });

  it('reports whether first-run setup is required', async () => {
    const before = await request(app.getHttpServer())
      .get('/auth/status')
      .expect(200);
    expect(before.body).toEqual({
      billing: false,
      confirmsEmail: false,
      registrationOpen: true,
      setupRequired: true,
      authenticated: false,
    });

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'owner@example.com', password: 'supersecret1' })
      .expect(201);

    const after = await request(app.getHttpServer())
      .get('/auth/status')
      .expect(200);
    expect(after.body).toEqual({
      billing: false,
      confirmsEmail: false,
      registrationOpen: false,
      setupRequired: false,
      authenticated: false,
    });
  });

  it('throttles repeated login attempts', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'hammer@example.com', password: 'supersecret1' })
      .expect(201);

    let last = 200;
    for (let i = 0; i < 12; i += 1) {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'hammer@example.com', password: 'supersecret1' });
      last = res.status;
    }
    expect(last).toBe(429);
  });

  it('tells a throttled sign in how long to wait', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'patient@example.com', password: 'supersecret1' })
      .expect(201);

    let refused: request.Response | undefined;
    for (let i = 0; i < 12 && !refused; i += 1) {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'patient@example.com', password: 'wrong-password-1' });
      if (res.status === 429) refused = res;
    }

    const envelope = refused?.body as ApiErrorEnvelope;
    expect(envelope.error).toBe('Too Many Requests');
    expect(envelope.retryAfterSeconds).toBeGreaterThan(0);
    expect(envelope.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect(envelope.message).toBe(
      `Too many attempts from this address. Try again in ${describeWait(envelope.retryAfterSeconds ?? 0)}.`,
    );
    expect(refused?.headers['retry-after']).toBe(
      String(envelope.retryAfterSeconds),
    );
  });
});
