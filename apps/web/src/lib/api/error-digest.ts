import type { ApiErrorEnvelope } from "@asobeast/shared";

const DIGEST_PREFIX = "ASOBEAST_API_ERROR";
const SEPARATOR = ";";
const PLAN_REFUSAL = "plan";
const NOT_STARTED = "not-started";
const STATUS_PATTERN = /^[1-5][0-9]{2}$/;
const SECONDS_PATTERN = /^[0-9]+$/;

let occurrence = 0;

export interface ApiErrorDigest {
  statusCode: number;
  retryAfterSeconds: number | null;
  planRefusal: boolean;
  notStarted: boolean;
}

type DigestSource = Pick<
  ApiErrorEnvelope,
  "statusCode" | "retryAfterSeconds" | "rateLimit" | "notStarted"
>;

function honouredWait(seconds: number | undefined): number | null {
  if (seconds === undefined || !Number.isInteger(seconds)) return null;
  return seconds > 0 ? seconds : null;
}

export function apiErrorDigestOf(envelope: DigestSource): ApiErrorDigest {
  return {
    statusCode: envelope.statusCode,
    retryAfterSeconds: honouredWait(envelope.retryAfterSeconds),
    planRefusal: envelope.rateLimit !== undefined,
    notStarted: envelope.notStarted === true,
  };
}

function refusalOf({ planRefusal, notStarted }: ApiErrorDigest): string {
  if (planRefusal) return PLAN_REFUSAL;
  return notStarted ? NOT_STARTED : "";
}

export function writeApiErrorDigest(envelope: DigestSource): string {
  const digest = apiErrorDigestOf(envelope);
  occurrence += 1;
  return [
    DIGEST_PREFIX,
    digest.statusCode,
    digest.retryAfterSeconds ?? "",
    refusalOf(digest),
    occurrence.toString(36),
  ].join(SEPARATOR);
}

function statusFrom(value: string | undefined): number | null {
  return value !== undefined && STATUS_PATTERN.test(value)
    ? Number(value)
    : null;
}

function secondsFrom(value: string | undefined): number | null {
  return value !== undefined && SECONDS_PATTERN.test(value)
    ? honouredWait(Number(value))
    : null;
}

export function readApiErrorDigest(
  digest: string | undefined,
): ApiErrorDigest | null {
  if (digest === undefined) return null;

  const [prefix, status, retryAfter, refusal] = digest.split(SEPARATOR);
  if (prefix !== DIGEST_PREFIX) return null;

  const statusCode = statusFrom(status);
  if (statusCode === null) return null;

  return {
    statusCode,
    retryAfterSeconds: secondsFrom(retryAfter),
    planRefusal: refusal === PLAN_REFUSAL,
    notStarted: refusal === NOT_STARTED,
  };
}

export function answerOf(error: unknown): ApiErrorDigest | null {
  if (typeof error !== "object" || error === null || !("digest" in error)) {
    return null;
  }
  return typeof error.digest === "string"
    ? readApiErrorDigest(error.digest)
    : null;
}
