import type { ApiErrorEnvelope } from "@asobeast/shared";
import { describe, expect, it, vi } from "vitest";
import { ApiError, writeApiErrorDigest } from "@/lib/api";
import {
  busyRetry,
  retryDelayFor,
  shouldRetry,
  noteWhileBusy,
  tryAgainIfBusy,
} from "./query-retry";

function apiError(statusCode: number, retryAfterSeconds?: number): ApiError {
  const envelope: ApiErrorEnvelope = {
    statusCode,
    error: "Error",
    message: "boom",
    path: "/portfolio",
    timestamp: "2026-08-25T10:30:26.118Z",
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  };
  return new ApiError(envelope);
}

function streamedError(statusCode: number, retryAfterSeconds?: number): Error {
  return Object.assign(new Error("An error occurred"), {
    digest: writeApiErrorDigest({ statusCode, retryAfterSeconds }),
  });
}

const missedTurn = {
  statusCode: 503,
  retryAfterSeconds: 5,
  notStarted: true,
} as const;

const refusedTurn = (): ApiError =>
  new ApiError({ ...apiError(503, 5).envelope, ...missedTurn });

const streamedRefusedTurn = (): Error =>
  Object.assign(new Error("An error occurred"), {
    digest: writeApiErrorDigest(missedTurn),
  });

describe("shouldRetry", () => {
  it("never spends more budget on a refusal the API already decided", () => {
    for (const statusCode of [401, 402, 403, 404, 429]) {
      expect(shouldRetry(0, apiError(statusCode))).toBe(false);
    }
  });

  it("tries a lost request once more", () => {
    expect(shouldRetry(0, new TypeError("Failed to fetch"))).toBe(true);
    expect(shouldRetry(1, new TypeError("Failed to fetch"))).toBe(false);
  });

  it("tries an answer from a proxy that never reached the API once more", () => {
    expect(shouldRetry(0, apiError(502))).toBe(true);
    expect(shouldRetry(1, apiError(502))).toBe(false);
  });

  it("tries a server that named its wait once more", () => {
    expect(shouldRetry(0, apiError(503, 10))).toBe(true);
    expect(shouldRetry(1, apiError(503, 10))).toBe(false);
  });

  it.each([
    ["answered in the browser", refusedTurn],
    ["streamed from the server", streamedRefusedTurn],
  ])("keeps asking for a turn, up to ten times, %s", (_from, refusal) => {
    expect(shouldRetry(0, refusal())).toBe(true);
    expect(shouldRetry(9, refusal())).toBe(true);
    expect(shouldRetry(10, refusal())).toBe(false);
  });

  it("gives up on another failure met while asking for a turn", () => {
    expect(shouldRetry(3, apiError(503, 30))).toBe(false);
    expect(shouldRetry(3, apiError(504, 30))).toBe(false);
    expect(shouldRetry(3, apiError(502))).toBe(false);
  });

  it("never sends again a read that timed out", () => {
    expect(shouldRetry(0, apiError(504, 30))).toBe(false);
  });

  it("never sends again a server error", () => {
    expect(shouldRetry(0, apiError(500))).toBe(false);
  });

  it("never sends again a 503 that names no wait", () => {
    expect(shouldRetry(0, apiError(503))).toBe(false);
  });

  it("never sends again an aborted read", () => {
    expect(shouldRetry(0, new DOMException("aborted", "AbortError"))).toBe(
      false,
    );
  });

  it("never sends again another transport error", () => {
    expect(shouldRetry(0, new TypeError("Unexpected token"))).toBe(false);
  });

  it("reads a streamed failure from its digest", () => {
    expect(shouldRetry(0, streamedError(503, 10))).toBe(true);
    expect(shouldRetry(1, streamedError(503, 10))).toBe(false);
    expect(shouldRetry(0, streamedError(504, 30))).toBe(false);
    expect(shouldRetry(0, new Error("boom"))).toBe(false);
  });
});

describe("retryDelayFor", () => {
  it("waits the seconds the refusal asked for", () => {
    expect(retryDelayFor(0, apiError(503, 4))).toBe(4_000);
  });

  it("waits the seconds a streamed refusal asked for", () => {
    expect(retryDelayFor(0, streamedError(503, 10))).toBe(10_000);
  });

  it("backs off exponentially when no wait was given", () => {
    expect(retryDelayFor(0, apiError(500))).toBe(1_000);
    expect(retryDelayFor(1, apiError(500))).toBe(2_000);
    expect(retryDelayFor(2, new Error("offline"))).toBe(4_000);
  });

  it("caps its own backoff at thirty seconds", () => {
    expect(retryDelayFor(20, new Error("offline"))).toBe(30_000);
  });

  it("backs off itself rather than trust a wait it cannot use", () => {
    expect(retryDelayFor(0, apiError(503, 0))).toBe(1_000);
    expect(retryDelayFor(0, apiError(503, -4))).toBe(1_000);
  });
});

describe("busyRetry", () => {
  it("tries a busy server once more", () => {
    expect(busyRetry.retry(0, apiError(503, 4))).toBe(true);
    expect(busyRetry.retry(1, apiError(503, 4))).toBe(false);
  });

  it("never retries a 503 that names no wait", () => {
    expect(busyRetry.retry(0, apiError(503))).toBe(false);
  });

  it("never retries a refusal, a store failure or a lost connection", () => {
    for (const error of [
      apiError(400),
      apiError(402),
      apiError(409),
      apiError(422),
      apiError(429, 4),
      apiError(500),
      apiError(502),
      new TypeError("fetch failed"),
    ]) {
      expect(busyRetry.retry(0, error)).toBe(false);
    }
  });

  it("waits the seconds the busy answer asked for", () => {
    expect(busyRetry.retryDelay(0, apiError(503, 4))).toBe(4_000);
  });
});

describe("noteWhileBusy", () => {
  const FEW = "The server is busy. Trying again in a few seconds.";
  const mutation = (
    isPending: boolean,
    failureCount: number,
    waitSeconds = 4,
  ) => ({
    isPending,
    failureCount,
    failureReason: failureCount > 0 ? apiError(503, waitSeconds) : null,
  });

  it("says the server is busy only while a mutation waits between tries", () => {
    expect(noteWhileBusy(mutation(true, 1), null)).toBe(FEW);
    expect(noteWhileBusy(mutation(true, 0), null)).toBe(null);
    expect(noteWhileBusy(mutation(false, 1), null)).toBe(null);
  });

  it("names a wait that is longer than a few seconds", () => {
    expect(noteWhileBusy(mutation(true, 1, 30), null)).toBe(
      "The server is busy. Trying again in about 30 seconds.",
    );
  });

  it("keeps the form's own note when nothing waits", () => {
    expect(noteWhileBusy(mutation(false, 0), "Not supported")).toBe(
      "Not supported",
    );
  });
});

describe("tryAgainIfBusy", () => {
  it("sends a request a busy server refused once more after its wait", async () => {
    vi.useFakeTimers();
    const request = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(apiError(503, 2))
      .mockResolvedValueOnce("added");

    const answer = tryAgainIfBusy(request);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    await expect(answer).resolves.toBe("added");
    expect(request).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("gives up with the second busy answer", async () => {
    vi.useFakeTimers();
    const second = apiError(503, 2);
    const request = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(apiError(503, 2))
      .mockRejectedValueOnce(second);

    const answer = tryAgainIfBusy(request);
    const settled = expect(answer).rejects.toBe(second);
    await vi.advanceTimersByTimeAsync(2_000);

    await settled;
    expect(request).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("never sends again what was refused for another reason", async () => {
    const refusal = apiError(429, 4);
    const request = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(refusal);

    await expect(tryAgainIfBusy(request)).rejects.toBe(refusal);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
