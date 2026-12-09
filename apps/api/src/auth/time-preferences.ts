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

export function preferenceChanges(
  request: UpdatePreferencesRequest,
): Prisma.UserUpdateInput {
  return {
    ...(request.timeZone === undefined ? {} : { timeZone: request.timeZone }),
    ...(request.clockFormat === undefined
      ? {}
      : { clockFormat: request.clockFormat }),
  };
}
