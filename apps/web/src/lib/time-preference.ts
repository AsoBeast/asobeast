import {
  isClockFormat,
  isValidTimeZone,
  type AuthUser,
  type ClockFormat,
} from "@asobeast/shared";
import { cachedIn } from "./bounded-cache";

export type TimePreference = {
  timeZone: string | null;
  clockFormat: ClockFormat | null;
};

export const NO_TIME_PREFERENCE: TimePreference = {
  timeZone: null,
  clockFormat: null,
};

export function timePreferenceOf(
  user: AuthUser | null | undefined,
): TimePreference {
  if (!user) return NO_TIME_PREFERENCE;
  return {
    timeZone: isValidTimeZone(user.timeZone) ? user.timeZone : null,
    clockFormat: isClockFormat(user.clockFormat) ? user.clockFormat : null,
  };
}

export function chosenZone(
  user: AuthUser | undefined,
  preferred: string | null,
): string | null {
  return user ? (user.timeZone ?? null) : preferred;
}

const ZONE_CHECK_LIMIT = 64;
const zoneChecks = new Map<string, boolean>();

const readableZone = (zone: string): boolean =>
  cachedIn(zoneChecks, zone, ZONE_CHECK_LIMIT, () => isValidTimeZone(zone));

export function effectiveZone(
  preferred: string | null | undefined,
  browser: string,
): string {
  return preferred && readableZone(preferred) ? preferred : browser;
}

export function effectiveClock(
  preferred: ClockFormat | null | undefined,
  browser: ClockFormat,
): ClockFormat {
  return preferred ?? browser;
}
