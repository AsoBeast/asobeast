import { readCookieValue } from "./cookie-value";

export const VIEWER_ZONE_COOKIE = "asobeast_tz";

const ZONE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const ZONE_MAX_CHARS = 64;
const UNKNOWN_ZONE = "Etc/Unknown";

export function isValidTimeZone(value: string | undefined): value is string {
  if (!value || value.length > ZONE_MAX_CHARS || value === UNKNOWN_ZONE) {
    return false;
  }
  if (value !== "UTC" && !value.includes("/")) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function trustedZone(value: string | undefined): string {
  return isValidTimeZone(value) ? value : "UTC";
}

export function readBrowserZone(): string {
  return trustedZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
}

export function zoneCookie(zone: string): string {
  return `${VIEWER_ZONE_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=${ZONE_COOKIE_MAX_AGE}; samesite=lax`;
}

export function zoneCookieToWrite(
  cookieString: string,
  browserZone: string,
): string | null {
  return readCookieValue(cookieString, VIEWER_ZONE_COOKIE) === browserZone
    ? null
    : zoneCookie(browserZone);
}

export interface ZoneStore {
  subscribe(listener: () => void): () => void;
  snapshot(): string;
}

export function zoneStore(read: () => string): ZoneStore {
  let current: string | undefined;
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
