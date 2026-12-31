import type { NextRequest } from "next/server";
import {
  KEYWORD_TURN_ROUTES,
  KEYWORD_TURN_WAIT_MS,
  type ApiErrorEnvelope,
} from "@asobeast/shared";
import { AI_ANSWER_WAIT_MS, waitsForAiAnswer } from "./ai-answer-routes";
import { FORWARDED_FOR_HEADER, trustedClientAddress } from "./client-address";
import { localeHeader } from "./locale-header";
import { RequestBodyTooLargeError, readBoundedBody } from "./request-body";
import { matchesAnyOf } from "./route-match";

const API_BASE = process.env.API_INTERNAL_URL ?? "http://localhost:4000";
const UPSTREAM_TIMEOUT_MS = Number(process.env.API_PROXY_TIMEOUT_MS ?? 30_000);
const UPSTREAM_TIMEOUT_RETRY_AFTER_SECONDS = 30;

const FORWARDED_HEADERS = [
  "cookie",
  "authorization",
  "accept",
  "content-encoding",
  "x-correlation-id",
  "stripe-signature",
] as const;

const FORWARDED_HEADER_PREFIX = "mcp-";

const RETURNED_HEADERS = [
  "allow",
  "cache-control",
  "content-disposition",
  "content-language",
  "location",
  "x-robots-tag",
  "x-accel-buffering",
  "retry-after",
  "www-authenticate",
  "ratelimit-limit",
  "ratelimit-remaining",
  "ratelimit-reset",
] as const;

function requestHeaders(request: NextRequest): Headers {
  const headers = new Headers({
    "content-type": request.headers.get("content-type") ?? "application/json",
    ...localeHeader(
      request.headers.get("cookie"),
      request.headers.get("authorization"),
    ),
  });
  for (const name of FORWARDED_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  request.headers.forEach((value, name) => {
    if (name.startsWith(FORWARDED_HEADER_PREFIX)) headers.set(name, value);
  });
  const clientAddress = trustedClientAddress(request);
  if (clientAddress) headers.set(FORWARDED_FOR_HEADER, clientAddress);
  return headers;
}

function responseHeaders(upstream: Response): Headers {
  const headers = new Headers({
    "content-type": upstream.headers.get("content-type") ?? "application/json",
  });
  for (const name of RETURNED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  for (const setCookie of upstream.headers.getSetCookie()) {
    headers.append("set-cookie", setCookie);
  }
  return headers;
}

function envelopeOf(
  request: NextRequest,
  statusCode: number,
  error: string,
  message: string,
): ApiErrorEnvelope {
  return {
    statusCode,
    error,
    message,
    path: request.nextUrl.pathname,
    timestamp: new Date().toISOString(),
  };
}

export function errorResponse(
  request: NextRequest,
  statusCode: number,
  error: string,
  message: string,
): Response {
  return Response.json(envelopeOf(request, statusCode, error, message), {
    status: statusCode,
  });
}

const HIDDEN_SURFACE_HEADERS = {
  "x-robots-tag": "noindex, nofollow",
  "cache-control": "no-store",
} as const;

export function notFoundRoute(request: NextRequest): Response {
  const response = errorResponse(
    request,
    404,
    "Not Found",
    `Cannot ${request.method} ${request.nextUrl.pathname}`,
  );
  for (const [name, value] of Object.entries(HIDDEN_SURFACE_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
}

function payloadTooLarge(request: NextRequest, error: Error): Response {
  const response = errorResponse(
    request,
    413,
    "Payload Too Large",
    error.message,
  );
  response.headers.set("connection", "close");
  return response;
}

function gatewayTimeout(request: NextRequest): Response {
  const retryAfterSeconds = UPSTREAM_TIMEOUT_RETRY_AFTER_SECONDS;
  const envelope: ApiErrorEnvelope = {
    ...envelopeOf(
      request,
      504,
      "Gateway Timeout",
      "The API did not respond in time.",
    ),
    retryAfterSeconds,
  };
  return Response.json(envelope, {
    status: 504,
    headers: { "retry-after": String(retryAfterSeconds) },
  });
}

function unreachable(request: NextRequest, error: unknown): Response {
  return error instanceof Error && error.name === "TimeoutError"
    ? gatewayTimeout(request)
    : errorResponse(request, 502, "Bad Gateway", "The API is unreachable.");
}

const DOT_SEGMENTS = new Set([".", ".."]);

function upstreamPath(segments: string[]): string | null {
  return segments.some((segment) => DOT_SEGMENTS.has(segment))
    ? null
    : segments.map(encodeURIComponent).join("/");
}

const waitsForTurn = matchesAnyOf(KEYWORD_TURN_ROUTES);

function upstreamTimeoutMs(method: string, segments: string[]): number {
  if (waitsForAiAnswer(method, segments)) {
    return Math.max(UPSTREAM_TIMEOUT_MS, AI_ANSWER_WAIT_MS);
  }
  return waitsForTurn(method, segments)
    ? UPSTREAM_TIMEOUT_MS + KEYWORD_TURN_WAIT_MS
    : UPSTREAM_TIMEOUT_MS;
}

async function fetchUpstream(
  request: NextRequest,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const deadline = new AbortController();
  const timer = setTimeout(
    () =>
      deadline.abort(
        new DOMException("upstream headers timed out", "TimeoutError"),
      ),
    timeoutMs,
  );
  try {
    return await fetch(url, {
      ...init,
      signal: AbortSignal.any([deadline.signal, request.signal]),
    });
  } finally {
    clearTimeout(timer);
  }
}

export function apiRoute(
  ...segments: string[]
): (request: NextRequest) => Promise<Response> {
  return (request) => proxyToApi(request, segments);
}

export async function proxyToApi(
  request: NextRequest,
  segments: string[],
): Promise<Response> {
  const path = upstreamPath(segments);
  if (path === null) {
    return errorResponse(request, 404, "Not Found", "Cannot resolve path.");
  }
  let body: Uint8Array<ArrayBuffer> | undefined;
  if (request.method !== "GET" && request.method !== "HEAD") {
    try {
      body = await readBoundedBody(request);
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) {
        return payloadTooLarge(request, error);
      }
      throw error;
    }
  }

  try {
    const upstream = await fetchUpstream(
      request,
      `${API_BASE}/${path}${request.nextUrl.search}`,
      {
        method: request.method,
        headers: requestHeaders(request),
        body,
        cache: "no-store",
        redirect: "manual",
      },
      upstreamTimeoutMs(request.method, segments),
    );
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders(upstream),
    });
  } catch (error) {
    return unreachable(request, error);
  }
}
