import type { Prisma } from '@prisma/client';
import {
  ClockFormat,
  isClockFormat,
  isValidTimeZone,
  TIME_ZONES,
  UpdatePreferencesRequest,
} from '@asobeast/shared';

export function storedTimeZone(value: string | null): string | null {
  return isValidTimeZone(value) ? value : null;
}

export function storedClockFormat(value: string | null): ClockFormat | null {
  return isClockFormat(value) ? value : null;
}

const LISTED_ZONES: ReadonlyMap<string, string> = new Map(
  ['UTC', ...TIME_ZONES].map((zone) => [zone.toLowerCase(), zone]),
);

function inItsOwnCase(zone: string): string {
  return (
    LISTED_ZONES.get(zone.toLowerCase()) ??
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions()
      .timeZone
  );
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
