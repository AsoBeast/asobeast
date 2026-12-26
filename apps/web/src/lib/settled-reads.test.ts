import { QueryClient, type QueryKey } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settledReads } from "./settled-reads";

const AUDIT = ["apps", "app-1", "audit"] as const;
const SUMMARY = ["apps", "app-1", "summary"] as const;

function held() {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  return { promise, resolve: () => resolve("answer"), reject };
}

describe("settledReads", () => {
  let client: QueryClient;

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  afterEach(() => client.clear());

  const start = (queryKey: QueryKey, promise: Promise<string>) =>
    client.prefetchQuery({ queryKey, queryFn: () => promise });

  const watch = (keys: readonly QueryKey[]) => {
    const reads = settledReads(client, keys);
    const changed = vi.fn();
    return { read: reads.read, changed, stop: reads.subscribe(changed) };
  };

  it("waits for a read nobody has started", () => {
    expect(settledReads(client, [AUDIT]).read()).toBe(false);
  });

  it("knows at once that every read is already there", () => {
    client.setQueryData(AUDIT, "answer");

    expect(settledReads(client, [AUDIT]).read()).toBe(true);
  });

  it("waits until the last of several reads has loaded or failed", async () => {
    const audit = held();
    const summary = held();
    const { read, changed } = watch([AUDIT, SUMMARY]);
    const started = [
      start(AUDIT, audit.promise),
      start(SUMMARY, summary.promise),
    ];

    audit.resolve();
    await started[0];
    expect(read()).toBe(false);
    expect(changed).not.toHaveBeenCalled();

    summary.reject(new Error("the audit is busy"));
    await started[1];
    await vi.waitFor(() => expect(read()).toBe(true));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("waits again while a failed read is tried again", async () => {
    await start(AUDIT, Promise.reject(new Error("down")));
    const { read } = watch([AUDIT]);
    expect(read()).toBe(true);

    const again = held();
    const retried = start(AUDIT, again.promise);
    await vi.waitFor(() => expect(read()).toBe(false));

    again.resolve();
    await retried;
    await vi.waitFor(() => expect(read()).toBe(true));
  });

  it("stays settled while loaded data is refreshed", async () => {
    client.setQueryData(AUDIT, "answer");
    const { read, changed } = watch([AUDIT]);
    const refresh = held();
    const refreshed = client.fetchQuery({
      queryKey: AUDIT,
      queryFn: () => refresh.promise,
      staleTime: 0,
    });

    refresh.resolve();
    await refreshed;
    expect(read()).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  });

  it("stays settled when a failed read leaves the cache", async () => {
    await start(AUDIT, Promise.reject(new Error("down")));
    const { read } = watch([AUDIT]);

    client.removeQueries({ queryKey: AUDIT });
    client.setQueryData(SUMMARY, "answer");

    expect(read()).toBe(true);
  });

  it("stops listening once nobody subscribes", async () => {
    const { changed, stop } = watch([AUDIT]);
    stop();
    client.setQueryData(AUDIT, "answer");
    await Promise.resolve();

    expect(changed).not.toHaveBeenCalled();
  });
});
