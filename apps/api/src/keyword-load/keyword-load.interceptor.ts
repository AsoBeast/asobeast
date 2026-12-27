import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { finalize, Observable } from 'rxjs';
import { readsOnly } from '../auth/read-access';
import { settledSignal } from '../common/async/settled-signal';
import { isStorableText } from '../common/validation/storable-text.pipe';
import { KeywordTurns } from './keyword-turns.service';
import { LOADS_KEYWORDS_KEY } from './loads-keywords.decorator';

const appOf = ({
  params,
  query,
}: Request<{ id?: string }>): string | undefined =>
  params.id ??
  (typeof query.appId === 'string' && query.appId ? query.appId : undefined);

@Injectable()
export class KeywordLoadInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly turns: KeywordTurns,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    if (
      !this.reflector.get<boolean>(LOADS_KEYWORDS_KEY, context.getHandler())
    ) {
      return next.handle();
    }
    const http = context.switchToHttp();
    const request = http.getRequest<Request<{ id?: string }>>();
    const appId = appOf(request);
    if (!isStorableText(appId ?? '')) return next.handle();
    const left = readsOnly(this.reflector, context, request.method)
      ? settledSignal(http.getResponse<Response>())
      : undefined;
    const end = await this.turns.take(appId, left);
    return next.handle().pipe(finalize(end));
  }
}
