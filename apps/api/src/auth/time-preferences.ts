import type { Prisma } from '@prisma/client';
import {
  ClockFormat,
  FORMER_TIME_ZONE_NAMES,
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

const LISTED_ZONES: ReadonlyMap<string, string> = new Map([
  ...['UTC', ...TIME_ZONES].map((zone) => [zone.toLowerCase(), zone] as const),
  ...Object.entries(FORMER_TIME_ZONE_NAMES).map(
    ([zone, former]) => [former.toLowerCase(), zone] as const,
  ),
]);

function listedSpelling(zone: string): string {
  return (
    LISTED_ZONES.get(zone.toLowerCase()) ??
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions()
      .timeZone
  );
}

export function browserTimeZone(value: unknown): string | null {
  return typeof value === 'string' && isValidTimeZone(value)
    ? listedSpelling(value)
    : null;
}

export function preferenceChanges(
  request: UpdatePreferencesRequest,
): Prisma.UserUpdateInput {
  const changes: Prisma.UserUpdateInput = {};
  if (request.timeZone !== undefined) {
    changes.timeZone =
      request.timeZone === null ? null : listedSpelling(request.timeZone);
  }
  if (request.clockFormat !== undefined) {
    changes.clockFormat = request.clockFormat;
  }
  return changes;
}
