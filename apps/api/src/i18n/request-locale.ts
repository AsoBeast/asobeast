import { DEFAULT_LOCALE, LOCALE_HEADER, type Locale } from '@asobeast/shared';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { interfaceLocale } from './interface-locale';

export function requestLocale(
  request: Request & AuthenticatedRequest,
  development?: boolean,
): Locale {
  if (request.credential !== 'session') return DEFAULT_LOCALE;
  return interfaceLocale(request.get(LOCALE_HEADER), development);
}

export function signUpLocale(
  request: Request,
  development?: boolean,
): Locale | null {
  if (request.get('authorization')) return null;
  const locale = interfaceLocale(request.get(LOCALE_HEADER), development);
  return locale === DEFAULT_LOCALE ? null : locale;
}

export function localeOf(context: ExecutionContext): Locale {
  return requestLocale(
    context.switchToHttp().getRequest<Request & AuthenticatedRequest>(),
  );
}
