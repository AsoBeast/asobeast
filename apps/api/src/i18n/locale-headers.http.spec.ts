import {
  Controller,
  Get,
  Header,
  type INestApplication,
  NotFoundException,
  Res,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { LOCALE_HEADER, type Locale } from '@asobeast/shared';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { LocaleHeadersInterceptor } from './locale-headers.interceptor';
import { RequestLocale } from './request-locale.decorator';

@Controller()
class ProseController {
  @Get('prose')
  prose(@RequestLocale() locale: Locale) {
    return { locale };
  }

  @Get('secret')
  @Header('Cache-Control', 'no-store')
  secret() {
    return {};
  }

  @Get('stream')
  stream(@Res() res: Response) {
    res.end('done');
  }

  @Get('missing')
  missing() {
    throw new NotFoundException();
  }
}

const asSession = (
  req: Request & AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
) => {
  req.credential = 'session';
  next();
};

describe('the headers of a localized answer', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ProseController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: LocaleHeadersInterceptor },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use(asSession);
    await app.init();
  });

  afterAll(() => app.close());

  const get = (path: string, locale = 'en-XA') =>
    request(app.getHttpServer()).get(path).set(LOCALE_HEADER, locale);

  it('names the language and keeps the answer out of shared caches', async () => {
    const response = await get('/prose').expect(200, { locale: 'en-XA' });

    expect(response.headers).toMatchObject({
      'content-language': 'en-XA',
      'cache-control': 'private',
    });
  });

  it('adds nothing to an English answer', async () => {
    const response = await get('/prose', 'en').expect(200, { locale: 'en' });

    expect(response.headers).not.toHaveProperty('content-language');
    expect(response.headers).not.toHaveProperty('cache-control');
  });

  it('keeps a stricter cache rule', async () => {
    const response = await get('/secret').expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('leaves an answer the handler already sent alone', async () => {
    const response = await get('/stream').expect(200, 'done');

    expect(response.headers).not.toHaveProperty('content-language');
  });

  it('claims no language for an error, which stays English', async () => {
    const response = await get('/missing').expect(404);

    expect(response.headers).not.toHaveProperty('content-language');
  });
});
