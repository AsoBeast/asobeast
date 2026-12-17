import {
  answerOf,
  ApiError,
  apiErrorDigestOf,
  type ApiErrorDigest,
} from "@/lib/api";
import { formatRelativeTime } from "@/lib/format";

export type RecoveryAction =
  { kind: "retry" } | { kind: "link"; href: string; label: string };

export interface Recovery {
  title: string;
  body: string;
  action: RecoveryAction;
  expected: boolean;
}

export type RecoveryScope = "admin";

type Explanation = Omit<Recovery, "expected">;

const GENERIC: Recovery = {
  title: "Something went wrong",
  body: "The request did not finish. Try again.",
  action: { kind: "retry" },
  expected: false,
};

const LOST_REQUEST: Recovery = {
  title: "AsoBeast could not be reached",
  body: "The connection dropped before the request finished. Check your connection, then try again.",
  action: { kind: "retry" },
  expected: true,
};

const LOST_REQUEST_MESSAGE =
  /^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.)( \(.+\))?$/;

export function isLostRequest(error: unknown): boolean {
  return error instanceof TypeError && LOST_REQUEST_MESSAGE.test(error.message);
}

const BY_STATUS: Record<number, Explanation> = {
  401: {
    title: "Your session expired",
    body: "Sign in again to keep working. Nothing was lost.",
    action: { kind: "link", href: "/login", label: "Sign in" },
  },
  402: {
    title: "Collection is paused",
    body: "Choose a plan, or start your free trial, to keep tracking keywords and running the daily pipeline.",
    action: { kind: "link", href: "/upgrade", label: "See plans" },
  },
  403: {
    title: "You cannot see this",
    body: "This account does not have access to the requested resource.",
    action: { kind: "link", href: "/", label: "Back to apps" },
  },
  404: {
    title: "Not found",
    body: "This app or record no longer exists. It may have been deleted.",
    action: { kind: "link", href: "/", label: "Back to apps" },
  },
  504: {
    title: "This took too long",
    body: "AsoBeast did not answer in time. Try again in a minute.",
    action: { kind: "retry" },
  },
};

const BY_SCOPED_STATUS: Record<RecoveryScope, Record<number, Explanation>> = {
  admin: {
    404: {
      title: "The admin area is closed",
      body: "The admin endpoints answer not found unless your own workspace has a plan in force and is not suspended. Check the plan on the settings page, then reload.",
      action: { kind: "link", href: "/settings", label: "Open settings" },
    },
  },
};

function reopens(retryAfterSeconds: number | null): string {
  if (retryAfterSeconds === null) return "Try again in a moment.";
  const now = Date.now();
  const at = new Date(now + retryAfterSeconds * 1000);
  return `Try again ${formatRelativeTime(at.toISOString(), now)}.`;
}

function refused({
  planRefusal,
  retryAfterSeconds,
}: ApiErrorDigest): Explanation {
  return {
    title: planRefusal
      ? "Your plan's request budget is spent"
      : "Too many requests",
    body: planRefusal
      ? `This workspace has used the API requests its plan allows. ${reopens(retryAfterSeconds)}`
      : `The API refused this request because too many arrived in a short time. ${reopens(retryAfterSeconds)}`,
    action: { kind: "retry" },
  };
}

function busy(retryAfterSeconds: number): Explanation {
  return {
    title: "This could not be loaded",
    body: `The server is busy right now. Your data is safe. ${reopens(retryAfterSeconds)}`,
    action: { kind: "retry" },
  };
}

function explanationFor(
  digest: ApiErrorDigest,
  scope: RecoveryScope | undefined,
): Explanation | undefined {
  const { statusCode, retryAfterSeconds } = digest;
  if (statusCode === 429) return refused(digest);
  if (statusCode === 503 && retryAfterSeconds !== null) {
    return busy(retryAfterSeconds);
  }
  const scoped = scope && BY_SCOPED_STATUS[scope][statusCode];
  return scoped || BY_STATUS[statusCode];
}

function byStatus(
  digest: ApiErrorDigest,
  scope: RecoveryScope | undefined,
): Recovery | null {
  const known = explanationFor(digest, scope);
  return known ? { ...known, expected: true } : null;
}

export function isExplainedRefusal(error: unknown): boolean {
  const digest = answerOf(error);
  return (
    digest !== null &&
    digest.statusCode < 500 &&
    byStatus(digest, undefined) !== null
  );
}

export function recoveryFor(error: unknown, scope?: RecoveryScope): Recovery {
  if (error instanceof ApiError) {
    const { statusCode, message } = error.envelope;
    const known = byStatus(apiErrorDigestOf(error.envelope), scope);
    if (known) return known;
    if (statusCode >= 500) {
      return {
        title: "The API failed to answer",
        body: message,
        action: { kind: "retry" },
        expected: true,
      };
    }
    return { ...GENERIC, body: message, expected: true };
  }

  if (isLostRequest(error)) return LOST_REQUEST;

  const digest = answerOf(error);
  return (digest && byStatus(digest, scope)) ?? GENERIC;
}
