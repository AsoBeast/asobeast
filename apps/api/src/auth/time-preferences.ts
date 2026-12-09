import type { Prisma } from '@prisma/client';
import {
  ClockFormat,
  isClockFormat,
  isValidTimeZone,
  UpdatePreferencesRequest,
} from '@asobeast/shared';

export function storedTimeZone(value: string | null): string | null {
  return isValidTimeZone(value) ? value : null;
}

export function storedClockFormat(value: string | null): ClockFormat | null {
  return isClockFormat(value) ? value : null;
}

function inItsOwnCase(zone: string): string {
  const resolved = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
  }).resolvedOptions().timeZone;
  return resolved.toLowerCase() === zone.toLowerCase() ? resolved : zone;
}

export function preferenceChanges(
  request: UpdatePreferencesRequest,
): Prisma.UserUpdateInput {
  const changes: Prisma.UserUpdateInput = {};
  if (request.timeZone !== undefined) {
    changes.timeZone =
      request.timeZone === null ? null : inItsOwnCase(request.timeZone);
  }
  if (request.clockFormat !== undefined) {
    changes.clockFormat = request.clockFormat;
  }
  return changes;
}
