import { focusManager, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { slowReadNotes } from "./slow-reads";

const APP = ["apps", "app-1"] as const;
const SLOW = "Still loading. This is taking longer than usual.";
const BUSY = "The server is busy. Trying again in about 30 seconds.";

function busyAnswer(retryAfterSeconds?: number): ApiError {
  return new ApiError({
    statusCode: 503,
    error: "Service Unavailable",
    message: "The database took too long to answer.",
    path: "/apps/app-1/summary",
    timestamp: "2026-12-16T12:00:00.000Z",
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  });
}

function watch(client: QueryClient) {
  const notes = slowReadNotes(client, [APP]);
  const changed = vi.fn();
  const stop = notes.subscribe(changed);
  return { note: notes.read, changed, stop };
}

const read = (client: QueryClient, key: string, queryFn: () => unknown) =>
  void client.prefetchQuery({ queryKey: [...APP, key], queryFn });

const after = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("slowReadNotes", () => {
  let client: QueryClient;

  beforeEach(() => {
    vi.useFakeTimers();
    client = new QueryClient({
      defaultOptions: {
        queries: { retry: 1, retryDelay: 30_000 },
      },
    });
  });

  afterEach(() => {
    client.clear();
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  });

  it("stays quiet until a first read has run for ten seconds", async () => {
    const { note, changed } = watch(client);
    read(client, "summary", () => new Promise(() => undefined));

    await after(9_900);
    expect(note()).toBeNull();

    await after(200);
    expect(note()).toBe(SLOW);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("stops once the read lands", async () => {
    const { note } = watch(client);
    read(
      client,
      "summary",
      () => new Promise((resolve) => setTimeout(() => resolve("read"), 12_000)),
    );

    await after(11_000);
    expect(note()).toBe(SLOW);

    await after(1_100);
    expect(note()).toBeNull();
  });

  it("times each read on its own, so a run of short reads says nothing", async () => {
    const { note } = watch(client);
    for (const key of ["one", "two", "three"]) {
      read(
        client,
        key,
        () =>
          new Promise((resolve) => setTimeout(() => resolve("read"), 6_000)),
      );
      await after(5_900);
      expect(note()).toBeNull();
    }
  });

  it("counts from a read that was already running", async () => {
    read(client, "summary", () => new Promise(() => undefined));
    const { note } = watch(client);

    await after(10_100);
    expect(note()).toBe(SLOW);
  });

  it("names a busy server while its wait runs, then says it is still loading", async () => {
    const { note } = watch(client);
    let tries = 0;
    read(client, "summary", () => {
      tries += 1;
      return tries === 1
        ? Promise.reject(busyAnswer(30))
        : new Promise(() => undefined);
    });

    await after(100);
    expect(note()).toBe(BUSY);

    await after(30_000);
    expect(tries).toBe(2);
    expect(note()).toBe(SLOW);
  });

  it("names every wait of a read the server keeps putting off", async () => {
    client.setDefaultOptions({ queries: { retry: 5, retryDelay: 30_000 } });
    const { note } = watch(client);
    read(
      client,
      "summary",
      () =>
        new Promise((_resolve, reject) =>
          setTimeout(() => reject(busyAnswer(30)), 15_000),
        ),
    );

    for (const _try of ["first", "second", "third"]) {
      await after(15_100);
      expect(note()).toBe(BUSY);
      await after(30_000);
      expect(note()).toBe(SLOW);
    }
  });

  it("keeps counting from the start when the viewer leaves and returns", async () => {
    const first = watch(client);
    read(client, "summary", () => new Promise(() => undefined));
    await after(4_000);
    first.stop();
    await after(5_000);

    const { note } = watch(client);

    await after(1_100);
    expect(note()).toBe(SLOW);
  });

  it("counts a read that is sent again from its own start", async () => {
    const first = watch(client);
    read(client, "summary", () => Promise.reject(busyAnswer()));
    await after(1_000);
    first.stop();
    await after(40_000);
    read(client, "summary", () => new Promise(() => undefined));

    const { note } = watch(client);

    await after(9_000);
    expect(note()).toBeNull();
    await after(1_100);
    expect(note()).toBe(SLOW);
  });

  it("announces no second wait when a retry held by a hidden tab goes ahead", async () => {
    client.mount();
    const { note } = watch(client);
    let tries = 0;
    read(client, "summary", () => {
      tries += 1;
      return tries === 1
        ? Promise.reject(busyAnswer(30))
        : new Promise(() => undefined);
    });
    await after(100);
    focusManager.setFocused(false);
    await after(40_000);
    expect(tries).toBe(1);

    focusManager.setFocused(true);
    await after(100);

    expect(tries).toBe(2);
    expect(note()).toBe(SLOW);
    client.unmount();
  });

  it("names no busy server for a failure without a wait", async () => {
    const { note } = watch(client);
    read(client, "summary", () => Promise.reject(busyAnswer()));

    await after(5_000);
    expect(note()).toBeNull();
  });

  it("ignores a refresh of data already on the page", async () => {
    client.setQueryData([...APP, "summary"], "read");
    const { note } = watch(client);
    client
      .fetchQuery({
        queryKey: [...APP, "summary"],
        queryFn: () => new Promise(() => undefined),
      })
      .catch(() => undefined);

    await after(20_000);
    expect(note()).toBeNull();
  });

  it("ignores the reads of another page", async () => {
    const { note } = watch(client);
    void client.prefetchQuery({
      queryKey: ["suggestions", "app-1"],
      queryFn: () => new Promise(() => undefined),
    });

    await after(20_000);
    expect(note()).toBeNull();
  });

  it("leaves no timer behind once nobody listens", async () => {
    const { stop } = watch(client);
    read(client, "summary", () => new Promise(() => undefined));
    await after(1_000);

    stop();

    expect(vi.getTimerCount()).toBe(0);
  });
});
