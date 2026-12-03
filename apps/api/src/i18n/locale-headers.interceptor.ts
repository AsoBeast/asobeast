import { LOCALE_HEADER, SOURCE_LOCALE, type Locale } from '@asobeast/shared';
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { type Observable, tap } from 'rxjs';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { requestLocale } from './request-locale';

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
    const http = context.switchToHttp();
    const request = http.getRequest<Request & AuthenticatedRequest>();
    const response = http.getResponse<Response>();
    if (request.credential === 'session') response.vary(LOCALE_HEADER);
    const locale = requestLocale(request);
    if (locale === SOURCE_LOCALE) return next.handle();
    return next.handle().pipe(tap(() => nameLanguage(response, locale)));
  }
}
