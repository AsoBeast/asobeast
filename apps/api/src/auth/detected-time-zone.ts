import { VIEWER_ZONE_COOKIE } from '@asobeast/shared';
import type { AuthenticatedRequest } from './auth.types';
import { browserTimeZone } from './time-preferences';

type CookieRequest = AuthenticatedRequest & {
  cookies?: Record<string, unknown>;
};

export function detectedTimeZone(request: CookieRequest): string | null {
  if (request.credential === 'token') return null;
  return browserTimeZone(request.cookies?.[VIEWER_ZONE_COOKIE]);
}
