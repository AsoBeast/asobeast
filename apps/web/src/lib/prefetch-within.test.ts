import { dehydrate, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prefetchWithin } from "./prefetch-within";

const KEY = ["icons"];
const WAIT_MS = 2_000;

const dehydrated = (client: QueryClient) =>
  dehydrate(client, { shouldDehydrateQuery: () => true }).queries.map(
    ({ state }) => state.data,
  );

describe("prefetchWithin", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps an answer that arrives in time", async () => {
    const client = new QueryClient();

    await prefetchWithin(
      client,
      { queryKey: KEY, queryFn: () => Promise.resolve("icon") },
      WAIT_MS,
    );

    expect(dehydrated(client)).toEqual(["icon"]);
    client.clear();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops waiting and leaves nothing pending for the browser", async () => {
    const client = new QueryClient();
    const waited = prefetchWithin(
      client,
      { queryKey: KEY, queryFn: () => new Promise<string>(() => undefined) },
      WAIT_MS,
    );

    await vi.advanceTimersByTimeAsync(WAIT_MS);
    await waited;

    expect(dehydrated(client)).toEqual([]);
  });
});
