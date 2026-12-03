import { SOURCE_LOCALE, LOCALE_HEADER, type Locale } from '@asobeast/shared';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { chosenLocale, interfaceLocale } from './interface-locale';

export function requestLocale(
  request: Request & AuthenticatedRequest,
  development?: boolean,
): Locale {
  if (request.credential !== 'session') return SOURCE_LOCALE;
  return interfaceLocale(request.get(LOCALE_HEADER), development);
}

export function signUpLocale(
  request: Request,
  development?: boolean,
): Locale | null {
  if (request.get('authorization')) return null;
  return chosenLocale(request.get(LOCALE_HEADER), development);
}

export function localeOf(context: ExecutionContext): Locale {
  return requestLocale(
    context.switchToHttp().getRequest<Request & AuthenticatedRequest>(),
  );
}
