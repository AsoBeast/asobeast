import { dehydrate, hydrate, QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { getQueryClient } from "./get-query-client";
import { authMeKey } from "./queries";
import { retryDelayFor } from "./query-retry";

async function refuseMutation(statusCode: number) {
  const client = getQueryClient();
  client.setQueryData(authMeKey, { id: "u1" });
  await client
    .getMutationCache()
    .build(client, {
      mutationFn: () =>
        Promise.reject(
          new ApiError({
            statusCode,
            error: "Refused",
            message: "This workspace is suspended.",
            path: "/apps",
            timestamp: "2026-10-05T10:00:00.000Z",
          }),
        ),
    })
    .execute(undefined)
    .catch(() => undefined);
  return client.getQueryState(authMeKey)?.isInvalidated;
}

describe("getQueryClient", () => {
  it("spends no extra request retrying while the server renders", async () => {
    let attempts = 0;

    await getQueryClient()
      .fetchQuery({
        queryKey: ["server-retry"],
        queryFn: () => {
          attempts += 1;
          throw new Error("the api is down");
        },
      })
      .catch(() => undefined);

    expect(attempts).toBe(1);
  });

  it("reads the account again after a write is refused as forbidden", async () => {
    await expect(refuseMutation(403)).resolves.toBe(true);
  });

  it("keeps the account after a write fails for another reason", async () => {
    await expect(refuseMutation(409)).resolves.toBe(false);
  });

  it("wires the shared retry delay into the query defaults", () => {
    expect(getQueryClient().getDefaultOptions().queries?.retryDelay).toBe(
      retryDelayFor,
    );
  });
});

describe("getQueryClient in the browser", () => {
  afterEach(() => {
    vi.doUnmock("@tanstack/react-query");
    vi.resetModules();
  });

  it("starts a streamed read anew that missed its turn before anything asked for it", async () => {
    vi.resetModules();
    vi.doMock("@tanstack/react-query", async (original) => ({
      ...(await original<typeof import("@tanstack/react-query")>()),
      isServer: false,
    }));
    const browser = (await import("./get-query-client")).getQueryClient();
    const queryKey = ["keywords"];
    const server = new QueryClient();
    void server.prefetchQuery({
      queryKey,
      queryFn: () =>
        Promise.reject(
          new ApiError({
            statusCode: 503,
            error: "Service Unavailable",
            message: "The server is busy with other requests.",
            path: "/apps/app-1/keywords",
            timestamp: "2026-12-31T10:00:00.000Z",
            retryAfterSeconds: 5,
            notStarted: true,
          }),
        ),
      retry: false,
    });

    hydrate(
      browser,
      dehydrate(server, {
        shouldDehydrateQuery: () => true,
        shouldRedactErrors: () => false,
      }),
    );
    expect(browser.getQueryState(queryKey)).toBeDefined();

    await vi.waitFor(() =>
      expect(browser.getQueryState(queryKey)).toBeUndefined(),
    );
  });
});
