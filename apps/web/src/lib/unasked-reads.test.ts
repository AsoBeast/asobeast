import {
  dehydrate,
  hydrate,
  QueryClient,
  QueryObserver,
} from "@tanstack/react-query";
import type { ApiErrorEnvelope } from "@asobeast/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { retryDelayFor, shouldRetry } from "./query-retry";
import { forgetUnaskedReads } from "./unasked-reads";

const WAIT_SECONDS = 5;
const QUERY_KEY = ["keywords"];
const MISSED_TURN = { notStarted: true } as const;

const refusal = (marker: Pick<ApiErrorEnvelope, "notStarted">) =>
  new ApiError({
    statusCode: 503,
    error: "Service Unavailable",
    message: "The server is busy with other requests.",
    path: "/apps/app-1/keywords",
    timestamp: "2026-12-31T10:00:00.000Z",
    retryAfterSeconds: WAIT_SECONDS,
    ...marker,
  });

const refuse = (marker: Pick<ApiErrorEnvelope, "notStarted">) => () =>
  Promise.reject(refusal(marker));

function streamRefusedRead(marker: Pick<ApiErrorEnvelope, "notStarted">) {
  const server = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      dehydrate: { shouldDehydrateQuery: () => true },
    },
  });
  void server.prefetchQuery({
    queryKey: QUERY_KEY,
    queryFn: refuse(marker),
  });
  return dehydrate(server, { shouldRedactErrors: () => false });
}

function openBrowser() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, retryDelay: retryDelayFor },
    },
  });
  forgetUnaskedReads(client);
  const status = () => client.getQueryState(QUERY_KEY)?.fetchStatus;
  return { client, status };
}

describe("forgetUnaskedReads", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("forgets a streamed read at once when nothing asked for it before it missed its turn", async () => {
    const { client, status } = openBrowser();

    hydrate(client, streamRefusedRead(MISSED_TURN));
    await vi.advanceTimersByTimeAsync(0);

    expect(status()).toBeUndefined();
  });

  it("lets a component that asks later try as often as any other", async () => {
    const { client } = openBrowser();
    hydrate(client, streamRefusedRead(MISSED_TURN));
    await vi.advanceTimersByTimeAsync(9 * WAIT_SECONDS * 1000);

    const queryFn = vi.fn(refuse(MISSED_TURN));
    const read = client.fetchQuery({
      queryKey: QUERY_KEY,
      queryFn,
      retry: shouldRetry,
    });
    const settled = expect(read).rejects.toBeInstanceOf(ApiError);
    await vi.advanceTimersByTimeAsync(60_000);
    await settled;

    expect(queryFn).toHaveBeenCalledTimes(11);
  });

  it("keeps a read a component waits for and asks again", async () => {
    const { client } = openBrowser();
    hydrate(client, streamRefusedRead(MISSED_TURN));
    new QueryObserver(client, {
      queryKey: QUERY_KEY,
      queryFn: () => "the list",
    });
    await vi.advanceTimersByTimeAsync(WAIT_SECONDS * 1000);

    expect(client.getQueryData(QUERY_KEY)).toBe("the list");
  });

  it("keeps a streamed read that may have run", async () => {
    const { client, status } = openBrowser();

    hydrate(client, streamRefusedRead({}));
    await vi.advanceTimersByTimeAsync(0);

    expect(status()).toBe("fetching");
  });

  it("keeps the data a refused newer read would have replaced", async () => {
    const { client } = openBrowser();
    client.setQueryData(QUERY_KEY, "the list", { updatedAt: 1 });

    hydrate(client, streamRefusedRead(MISSED_TURN));
    await vi.advanceTimersByTimeAsync(0);

    expect(client.getQueryData(QUERY_KEY)).toBe("the list");
  });
});
