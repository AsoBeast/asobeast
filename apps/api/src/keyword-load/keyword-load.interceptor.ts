import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { finalize, Observable } from 'rxjs';
import { READ_METHODS } from '../auth/read-access';
import { settledSignal } from '../common/async/settled-signal';
import { isStorableText } from '../common/validation/storable-text.pipe';
import { KeywordTurns } from './keyword-turns.service';
import { LOADS_KEYWORDS_KEY } from './loads-keywords.decorator';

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
    const { method, params } = http.getRequest<Request<{ id?: string }>>();
    if (!isStorableText(params.id ?? '')) return next.handle();
    const left = READ_METHODS.includes(method)
      ? settledSignal(http.getResponse<Response>())
      : undefined;
    const end = await this.turns.take(params.id, left);
    return next.handle().pipe(finalize(end));
  }
}
