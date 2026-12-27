import {
  Controller,
  Get,
  INestApplication,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { App } from 'supertest/types';
import { ReadOnlyEndpoint } from '../auth/read-access';
import { AllExceptionsFilter } from '../common/all-exceptions.filter';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { StorableTextPipe } from '../common/validation/storable-text.pipe';
import { ErrorTracking } from '../observability/error-tracking.service';
import { PrismaService } from '../prisma/prisma.service';
import { KeywordLoadBusyError } from './keyword-load.errors';
import { KeywordLoadGate } from './keyword-load.gate';
import { LoadsKeywords } from './loads-keywords.decorator';
import { KeywordLoadModule } from './keyword-load.module';
import { KeywordTurns } from './keyword-turns.service';

const LISTS: Record<string, number> = { small: 10, large: 6_000, other: 6_000 };
const WORKSPACE_KEYWORDS = 12_010;
const WORKSPACE = 'ws';
const OTHER_WORKSPACE = 'ws-other';

const keywordsOf = (appId: string | undefined): number =>
  appId === undefined ? WORKSPACE_KEYWORDS : (LISTS[appId] ?? 0);

describe('KeywordLoadInterceptor', () => {
  const workspace = new WorkspaceContext();
  const capture = jest.fn();
  const count = jest.fn(({ where }: { where: { appId?: string } }) =>
    Promise.resolve(keywordsOf(where.appId)),
  );
  let app: INestApplication<App>;
  let loading: string[];
  let saved: string[];
  let closed: string[];
  let mostAtOnce: number;
  let hold: Promise<void>;
  let letGo: () => void;

  const load = async (list: string) => {
    loading.push(list);
    mostAtOnce = Math.max(mostAtOnce, loading.length);
    await hold;
    loading.splice(loading.indexOf(list), 1);
    return { list, workspaceId: workspace.current };
  };

  @Controller()
  class ListsController {
    @Get('apps/:id/list')
    @LoadsKeywords()
    list(@Param('id') id: string) {
      return load(id);
    }

    @Patch('apps/:id/list')
    @LoadsKeywords()
    save(@Param('id') id: string) {
      saved.push(id);
      return load(id);
    }

    @Post('apps/:id/preview')
    @ReadOnlyEndpoint()
    @LoadsKeywords()
    preview(@Param('id') id: string) {
      return load(id);
    }

    @Get('portfolio')
    @LoadsKeywords()
    portfolio() {
      return load('workspace');
    }

    @Get('history')
    @LoadsKeywords('query')
    history() {
      return load('workspace');
    }

    @Get('apps/:id/missing')
    @LoadsKeywords()
    missing() {
      throw new NotFoundException();
    }

    @Get('apps/:id/light')
    light(@Param('id') id: string) {
      return { id };
    }
  }

  const enterScope = (req: Request, res: Response, next: NextFunction) =>
    workspace.openRequestScope(() => {
      res.once('close', () => closed.push(req.method));
      workspace.bind(req.get('x-workspace') ?? WORKSPACE);
      next();
    });

  beforeEach(async () => {
    loading = [];
    saved = [];
    closed = [];
    mostAtOnce = 0;
    hold = new Promise((resolve) => {
      letGo = resolve;
    });
    count.mockClear();
    capture.mockClear();
    const moduleRef = await Test.createTestingModule({
      imports: [KeywordLoadModule],
      controllers: [ListsController],
    })
      .useMocker((token) => {
        if (token === PrismaService) return { trackedKeyword: { count } };
        if (token === WorkspaceContext) return workspace;
        return undefined;
      })
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.use(enterScope);
    app.useGlobalPipes(new StorableTextPipe());
    app.useGlobalFilters(
      new AllExceptionsFilter({ capture } as unknown as ErrorTracking),
    );
    await app.init();
  });

  afterEach(() => app.close());

  const ask = async (path: string, workspaceId = WORKSPACE) =>
    request(app.getHttpServer()).get(path).set('x-workspace', workspaceId);

  const statusOf = async (path: string) => (await ask(path)).status;

  const until = async (reached: () => boolean) => {
    while (!reached()) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };

  const loadStarted = (list: string) => until(() => loading.includes(list));

  it('loads one large list at a time', async () => {
    const answers = ['large', 'other', 'large'].map((id) =>
      statusOf(`/apps/${id}/list`),
    );
    await loadStarted('large');
    letGo();

    expect(await Promise.all(answers)).toEqual([200, 200, 200]);
    expect(mostAtOnce).toBe(1);
  });

  it('lets a small list pass a large one', async () => {
    const large = statusOf('/apps/large/list');
    await loadStarted('large');
    const small = statusOf('/apps/small/list');
    await loadStarted('small');
    letGo();

    expect(await Promise.all([large, small])).toEqual([200, 200]);
  });

  it('weighs a route without an app by the whole workspace', async () => {
    letGo();

    expect(await statusOf('/portfolio')).toBe(200);
    expect(count).toHaveBeenCalledWith({ where: { appId: undefined } });
  });

  it.each([
    ['?appId=small', 'small'],
    ['?appId=', undefined],
    ['?appId=small&appId=other', undefined],
    ['?store=APP_STORE', undefined],
  ])('weighs a route narrowed by %s', async (query, appId) => {
    letGo();

    expect(await statusOf(`/history${query}`)).toBe(200);
    expect(count).toHaveBeenCalledWith({ where: { appId } });
  });

  it('leaves an app of the query no database can store to its handler', async () => {
    letGo();

    expect(await statusOf('/history?appId=a%00b')).toBe(200);
    expect(count).not.toHaveBeenCalled();
  });

  it.each(['/portfolio?appId=small', '/apps/large/list?appId=small'])(
    'counts the whole list of a route that ignores the query: %s',
    async (path) => {
      letGo();

      expect(await statusOf(path)).toBe(200);
      expect(count).toHaveBeenCalledWith({
        where: { appId: path.startsWith('/apps') ? 'large' : undefined },
      });
    },
  );

  it('gives the turn back when the handler fails', async () => {
    letGo();

    expect(await statusOf('/apps/large/missing')).toBe(404);
    expect(await statusOf('/apps/large/list')).toBe(200);
  });

  it.each(['a%00b', 'large%00'])(
    'leaves an id no database can store to its pipe: %s',
    async (id) => {
      letGo();

      expect(await statusOf(`/apps/${id}/list`)).toBe(404);
      expect(count).not.toHaveBeenCalled();
    },
  );

  it('asks nothing for a route without the mark', async () => {
    expect(await statusOf('/apps/large/light')).toBe(200);
    expect(count).not.toHaveBeenCalled();
  });

  it('reads its own workspace after a wait', async () => {
    const enter = jest.spyOn(app.get(KeywordLoadGate), 'enter');
    const first = ask('/apps/large/list');
    await loadStarted('large');
    const waited = ask('/apps/other/list', OTHER_WORKSPACE);
    await until(() => enter.mock.results.length === 2);
    letGo();

    expect((await first).body).toMatchObject({ workspaceId: WORKSPACE });
    expect((await waited).body).toMatchObject({ workspaceId: OTHER_WORKSPACE });
  });

  it('gives the turn back after a load inside a handler, failed or not', async () => {
    letGo();
    const during = <T>(work: () => Promise<T>) =>
      workspace.run(WORKSPACE, () =>
        app.get(KeywordTurns).during('large', work),
      );

    await expect(during(() => load('large'))).resolves.toMatchObject({
      list: 'large',
    });
    await expect(
      during(() => Promise.reject(new NotFoundException())),
    ).rejects.toThrow(NotFoundException);
    expect(await statusOf('/apps/large/list')).toBe(200);
  });

  it.each([
    ['list', 'get', '/apps/other/list'],
    ['preview sent as a POST', 'post', '/apps/other/preview'],
  ] as const)(
    'drops a %s whose client left the queue',
    async (_, method, path) => {
      const enter = jest.spyOn(app.get(KeywordLoadGate), 'enter');
      const first = ask('/apps/large/list');
      await loadStarted('large');
      const leaving = request(app.getHttpServer())[method](path);
      leaving.end(() => undefined);
      await until(() => enter.mock.results.length === 2);

      leaving.abort();

      await expect(enter.mock.results[1].value).rejects.toBeInstanceOf(
        KeywordLoadBusyError,
      );
      letGo();
      expect((await first).status).toBe(200);
    },
  );

  it('keeps a save in the queue although its client left', async () => {
    const enter = jest.spyOn(app.get(KeywordLoadGate), 'enter');
    const first = ask('/apps/large/list');
    await loadStarted('large');
    const saving = request(app.getHttpServer()).patch('/apps/other/list');
    saving.end(() => undefined);
    await until(() => enter.mock.results.length === 2);

    saving.abort();
    await until(() => closed.includes('PATCH'));
    letGo();
    await first;

    await expect(enter.mock.results[1].value).resolves.toBeDefined();
    await until(() => saved.includes('other'));
  });

  it('answers busy with a time to try again', async () => {
    const gate = app.get(KeywordLoadGate);
    const enter = gate.enter.bind(gate);
    jest
      .spyOn(gate, 'enter')
      .mockImplementation((list, left) => enter(list, left, 1));
    const first = ask('/apps/large/list');
    await loadStarted('large');

    const refused = await ask('/apps/other/list');
    letGo();
    await first;

    expect(refused.status).toBe(503);
    expect(refused.headers['retry-after']).toBe('5');
    expect(capture).not.toHaveBeenCalled();
  });
});
