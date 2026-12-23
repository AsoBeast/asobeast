import { VIEWER_ZONE_COOKIE } from '@asobeast/shared';
import type { Request } from 'express';
import type { AuthenticatedRequest } from './auth.types';
import { browserTimeZone } from './time-preferences';

export function detectedTimeZone(
  request: Pick<Request, 'cookies'> & AuthenticatedRequest,
): string | null {
  if (request.credential === 'token') return null;
  const cookies = request.cookies as Record<string, unknown> | undefined;
  return browserTimeZone(cookies?.[VIEWER_ZONE_COOKIE]);
}
