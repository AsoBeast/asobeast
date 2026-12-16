import type { RateLimitDetail } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { recoveryFor } from "./error-recovery";

const RATE_LIMIT: RateLimitDetail = {
  window: "minute",
  rateClass: "read",
  plan: "trial",
  limit: 300,
  resetSeconds: 4,
  upgradeTo: "indie",
};

function apiError(
  statusCode: number,
  message = "boom",
  retryAfterSeconds?: number,
): ApiError {
  return new ApiError({
    statusCode,
    error: "Error",
    message,
    path: "/health",
    timestamp: new Date().toISOString(),
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  });
}

function planRefusal(retryAfterSeconds?: number): ApiError {
  return new ApiError({
    statusCode: 429,
    error: "Too Many Requests",
    message: "Rate limit reached",
    path: "/portfolio",
    timestamp: new Date().toISOString(),
    rateLimit: RATE_LIMIT,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  });
}

describe("recoveryFor a lost request", () => {
  it.each([
    ["Chromium", "Failed to fetch"],
    ["WebKit", "Load failed"],
    ["Firefox", "NetworkError when attempting to fetch resource."],
    ["the reporter", "Failed to fetch (app.example.com)"],
  ])(
    "explains a request %s lost on the way and offers a retry",
    (_engine, message) => {
      expect(recoveryFor(new TypeError(message))).toEqual({
        title: "AsoBeast could not be reached",
        body: "The connection dropped before the request finished. Check your connection, then try again.",
        action: { kind: "retry" },
        expected: true,
      });
    },
  );
});

describe("recoveryFor", () => {
  it("offers a retry for an unknown error", () => {
    expect(recoveryFor(new Error("nope")).action).toEqual({ kind: "retry" });
  });

  it("sends an expired session to the login page", () => {
    expect(recoveryFor(apiError(401)).action).toEqual({
      kind: "link",
      href: "/login",
      label: "Sign in",
    });
  });

  it("says collection is paused and offers the plans or the trial", () => {
    expect(recoveryFor(apiError(402))).toMatchObject({
      title: "Collection is paused",
      body: "Choose a plan, or start your free trial, to keep tracking keywords and running the daily pipeline.",
    });
  });

  it("sends an unentitled account to the upgrade page, not a retry", () => {
    expect(recoveryFor(apiError(402)).action).toEqual({
      kind: "link",
      href: "/upgrade",
      label: "See plans",
    });
  });

  it("says a read that timed out took too long and when to try again", () => {
    expect(recoveryFor(apiError(504, "upstream timed out", 30))).toEqual({
      title: "This took too long",
      body: "AsoBeast did not answer in time. Try again in a minute.",
      action: { kind: "retry" },
      expected: true,
    });
  });

  it("explains a busy server without the message of its database", () => {
    const error = apiError(503, "The database took too long to answer.", 30);

    expect(recoveryFor(error)).toEqual({
      title: "This could not be loaded",
      body: "The server is busy right now. Your data is safe. Try again in 30 seconds.",
      action: { kind: "retry" },
      expected: true,
    });
  });

  it("explains a busy server the same across the server boundary", () => {
    const busy = apiError(503, "The database took too long to answer.", 30);
    const crossed = Object.assign(new Error("An error occurred"), {
      digest: busy.digest,
    });

    expect(recoveryFor(crossed)).toEqual(recoveryFor(busy));
  });

  it("keeps the message of an unavailable answer that names no wait", () => {
    expect(recoveryFor(apiError(503, "No AI key is set")).body).toBe(
      "No AI key is set",
    );
  });

  it.each([
    ["an expired session", apiError(401)],
    ["a timeout", apiError(504)],
    ["an unknown failure", new Error("boom")],
  ])("words %s without a dash for punctuation or jargon", (_case, error) => {
    const { title, body } = recoveryFor(error);

    expect(`${title} ${body}`).not.toMatch(/[—–]|transient|container|Redis/);
  });

  it("surfaces the envelope message for a server failure", () => {
    expect(recoveryFor(apiError(500, "database down")).body).toBe(
      "database down",
    );
  });

  it("names the plan budget and the wait when the API refuses a read", () => {
    const recovery = recoveryFor(planRefusal(4));

    expect(recovery.title).toContain("plan");
    expect(recovery.body).toContain("plan allows");
    expect(recovery.body).toContain("in 4 seconds");
    expect(recovery.body).not.toContain("store rate limiter");
  });

  it("blames no plan budget for a refusal the plan did not cause", () => {
    const recovery = recoveryFor(apiError(429, "Too many refreshes", 4));

    expect(recovery.title).toBe("Too many requests");
    expect(recovery.body).not.toContain("plan");
    expect(recovery.body).toContain("in 4 seconds");
  });

  it("promises no wait the refusal did not carry", () => {
    const recovery = recoveryFor(planRefusal());

    expect(recovery.body).toContain("Try again in a moment");
    expect(recovery.body).not.toMatch(/\d+ second/);
  });

  it("states a long wait in hours rather than in thousands of seconds", () => {
    const recovery = recoveryFor(apiError(429, "Too many refreshes", 43_200));

    expect(recovery.body).toContain("in 12 hours");
    expect(recovery.body).not.toContain("43200");
  });

  it("reads the refusal off a server render that lost its message", () => {
    const crossed = Object.assign(new Error("An error occurred"), {
      digest: planRefusal(4).digest,
    });

    expect(recoveryFor(crossed)).toEqual(recoveryFor(planRefusal(4)));
  });

  it("keeps a plan refusal apart from a plain refusal across the boundary", () => {
    const crossed = Object.assign(new Error("An error occurred"), {
      digest: apiError(429, "Too many refreshes", 4).digest,
    });

    expect(recoveryFor(crossed).title).toBe("Too many requests");
  });

  it("sends a server rendered session expiry to the login page", () => {
    const crossed = Object.assign(new Error("An error occurred"), {
      digest: apiError(401).digest,
    });

    expect(recoveryFor(crossed).action).toEqual({
      kind: "link",
      href: "/login",
      label: "Sign in",
    });
  });

  it("stays generic for a server rendered failure it cannot name", () => {
    const crossed = Object.assign(new Error("An error occurred"), {
      digest: apiError(500, "database down").digest,
    });

    expect(recoveryFor(crossed).body).toBe(recoveryFor(new Error("x")).body);
  });

  it("does not call a refused admin request a deleted record", () => {
    const recovery = recoveryFor(apiError(404), "admin");

    expect(recovery.body).not.toContain("no longer exists");
    expect(recovery.body).toContain("plan in force");
    expect(recovery.action).toEqual({
      kind: "link",
      href: "/settings",
      label: "Open settings",
    });
    expect(recovery.expected).toBe(true);
  });

  it("reads a refused admin request the same across the server boundary", () => {
    const crossed = Object.assign(new Error("An error occurred"), {
      digest: apiError(404).digest,
    });

    expect(recoveryFor(crossed, "admin").body).not.toContain(
      "no longer exists",
    );
    expect(recoveryFor(crossed, "admin")).toEqual(
      recoveryFor(apiError(404), "admin"),
    );
  });

  it("keeps the deleted record copy for a missing record elsewhere", () => {
    expect(recoveryFor(apiError(404)).body).toContain("no longer exists");
  });

  it("leaves every other status alone inside the admin area", () => {
    expect(recoveryFor(apiError(402), "admin")).toEqual(
      recoveryFor(apiError(402)),
    );
    expect(recoveryFor(apiError(504), "admin")).toEqual(
      recoveryFor(apiError(504)),
    );
  });

  it("never surfaces an internal identifier", () => {
    const error = Object.assign(new Error("kaboom"), { digest: "abc123" });
    expect(JSON.stringify(recoveryFor(error))).not.toContain("abc123");
  });

  it.each([
    ["an expired session", () => apiError(401)],
    ["a spent request budget", () => planRefusal(4)],
    ["a missing record", () => apiError(404)],
    ["a failure the api reported itself", () => apiError(500, "database down")],
    ["a refusal the api explained", () => apiError(409, "already exists")],
  ])("treats %s as expected, so it is never reported", (_case, build) => {
    expect(recoveryFor(build()).expected).toBe(true);
  });

  it.each([
    ["a client render failure", () => new Error("cannot read properties")],
    [
      "a server rendered failure it cannot name",
      () => Object.assign(new Error("An error occurred"), { digest: "abc123" }),
    ],
  ])("treats %s as unexpected", (_case, build) => {
    expect(recoveryFor(build()).expected).toBe(false);
  });
});
