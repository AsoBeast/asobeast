import { DEFAULT_LOCALE, type Locale } from '@asobeast/shared';
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { type Observable, tap } from 'rxjs';
import { localeOf } from './request-locale';

function nameLanguage(response: Response, locale: Locale): void {
  if (response.headersSent) return;
  response.setHeader('Content-Language', locale);
  if (!response.hasHeader('Cache-Control')) {
    response.setHeader('Cache-Control', 'private');
  }
}

@Injectable()
export class LocaleHeadersInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const locale = localeOf(context);
    if (locale === DEFAULT_LOCALE) return next.handle();
    const response = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(tap(() => nameLanguage(response, locale)));
  }
}
