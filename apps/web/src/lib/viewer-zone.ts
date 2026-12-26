import {
  type ClockFormat,
  isClockFormat,
  isValidTimeZone,
  VIEWER_ZONE_COOKIE,
} from "@asobeast/shared";
import { readCookieValue } from "./cookie-value";
import { TWELVE_HOUR, TWENTY_FOUR_HOUR } from "./format";

export { VIEWER_ZONE_COOKIE };
export const VIEWER_CLOCK_COOKIE = "asobeast_clock";

const VIEWER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function cookieZone(value: string | undefined): string | null {
  return isValidTimeZone(value) ? value : null;
}

export function trustedZone(value: string | undefined): string {
  return cookieZone(value) ?? "UTC";
}

export function trustedClock(value: string | undefined): ClockFormat {
  return isClockFormat(value) ? value : TWELVE_HOUR;
}

export function readBrowserZone(): string {
  return trustedZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
}

export function readBrowserClock(): ClockFormat {
  const { hour12 } = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
  }).resolvedOptions();
  return hour12 === false ? TWENTY_FOUR_HOUR : TWELVE_HOUR;
}

function viewerCookie(name: string, value: string): string {
  return `${name}=${encodeURIComponent(value)}; path=/; max-age=${VIEWER_COOKIE_MAX_AGE}; samesite=lax`;
}

function viewerCookieToWrite(
  cookieString: string,
  name: string,
  browserValue: string,
): string | null {
  return readCookieValue(cookieString, name) === browserValue
    ? null
    : viewerCookie(name, browserValue);
}

export function zoneCookie(zone: string): string {
  return viewerCookie(VIEWER_ZONE_COOKIE, zone);
}

export function zoneCookieToWrite(
  cookieString: string,
  browserZone: string,
): string | null {
  return viewerCookieToWrite(cookieString, VIEWER_ZONE_COOKIE, browserZone);
}

export function clockCookie(clock: ClockFormat): string {
  return viewerCookie(VIEWER_CLOCK_COOKIE, clock);
}

export function clockCookieToWrite(
  cookieString: string,
  browserClock: ClockFormat,
): string | null {
  return viewerCookieToWrite(cookieString, VIEWER_CLOCK_COOKIE, browserClock);
}

export interface BrowserValueStore<T extends string> {
  subscribe(listener: () => void): () => void;
  snapshot(): T;
}

export function browserValueStore<T extends string>(
  read: () => T,
): BrowserValueStore<T> {
  let current: T | undefined;
  const listeners = new Set<() => void>();

  const refresh = () => {
    const next = read();
    if (next === current) return;
    current = next;
    for (const listener of listeners) listener();
  };

  return {
    subscribe(listener) {
      if (listeners.size === 0) {
        current = read();
        document.addEventListener("visibilitychange", refresh);
        window.addEventListener("pageshow", refresh);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        document.removeEventListener("visibilitychange", refresh);
        window.removeEventListener("pageshow", refresh);
      };
    },
    snapshot() {
      current ??= read();
      return current;
    },
  };
}
