import type { BrowserContext } from "@playwright/test";
import {
  isClockFormat,
  isValidTimeZone,
  type AuthUser,
  type UpdatePreferencesRequest,
} from "@asobeast/shared";

export const TIME_PREFERENCE_COOKIE = "e2e_time_preference";
export const TIME_PREFERENCE_FAIL_COOKIE = "e2e_time_preference_fail";
export const AUTH_ME_LATENCY_COOKIE = "e2e_auth_me_latency";

export type StoredTime = Pick<AuthUser, "timeZone" | "clockFormat">;

const NOTHING_STORED: StoredTime = { timeZone: null, clockFormat: null };
const PREFERENCE_KEYS = new Set(["timeZone", "clockFormat"]);

const encoded = (stored: StoredTime): string =>
  Buffer.from(JSON.stringify(stored)).toString("base64url");

export async function seedTimePreference(
  context: BrowserContext,
  stored: Partial<StoredTime>,
): Promise<void> {
  await context.addCookies([
    {
      name: TIME_PREFERENCE_COOKIE,
      value: encoded({ ...NOTHING_STORED, ...stored }),
      domain: "localhost",
      path: "/",
    },
  ]);
}

const textOrNull = (value: unknown) =>
  typeof value === "string" ? value : null;

function decodedCookie(cookie: string): unknown {
  try {
    return JSON.parse(Buffer.from(cookie, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function storedTimeOf(cookie: string | undefined): StoredTime {
  const decoded = cookie ? decodedCookie(cookie) : null;
  if (typeof decoded !== "object" || decoded === null) return NOTHING_STORED;
  const { timeZone, clockFormat } = decoded as Record<string, unknown>;
  return {
    timeZone: textOrNull(timeZone),
    clockFormat: isClockFormat(clockFormat) ? clockFormat : null,
  };
}

function refusalOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return "The preferences are an object";
  }
  const unknown = Object.keys(body).find((key) => !PREFERENCE_KEYS.has(key));
  if (unknown) return `property ${unknown} should not exist`;
  const { timeZone, clockFormat } = body as UpdatePreferencesRequest;
  if (
    timeZone !== undefined &&
    timeZone !== null &&
    (typeof timeZone !== "string" || !isValidTimeZone(timeZone))
  ) {
    return "timeZone is UTC or an IANA time zone such as Europe/Warsaw";
  }
  if (
    clockFormat !== undefined &&
    clockFormat !== null &&
    !isClockFormat(clockFormat)
  ) {
    return "clockFormat must be one of the following values: 12h, 24h";
  }
  return null;
}

export type TimePreferenceUpdate =
  { stored: StoredTime; cookie: string } | { refusal: string };

export function updatedTimePreference(
  current: StoredTime,
  body: unknown,
): TimePreferenceUpdate {
  const refusal = refusalOf(body);
  if (refusal) return { refusal };
  const stored = { ...current, ...(body as UpdatePreferencesRequest) };
  return {
    stored,
    cookie: `${TIME_PREFERENCE_COOKIE}=${encoded(stored)}; Path=/`,
  };
}
