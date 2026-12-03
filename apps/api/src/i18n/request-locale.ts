import {
  DEFAULT_LOCALE,
  LOCALE_HEADER,
  resolveLocale,
  type Locale,
} from '@asobeast/shared';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../auth/auth.types';

export function requestLocale(
  request: Request & AuthenticatedRequest,
  development: boolean,
): Locale {
  if (request.credential !== 'session') return DEFAULT_LOCALE;
  return resolveLocale(request.get(LOCALE_HEADER), { development });
}

export function localeOf(context: ExecutionContext): Locale {
  return requestLocale(
    context.switchToHttp().getRequest<Request & AuthenticatedRequest>(),
    process.env.NODE_ENV !== 'production',
  );
}
