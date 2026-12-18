import {
  InfiniteQueryObserver,
  QueryClient,
  type MutationKey,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  QUERY_BOUNDS,
  type ReviewItem,
  type ReviewList,
  type ReviewReplyItem,
  type ReviewTranslation,
} from "@asobeast/shared";
import {
  anyStoredReviewOptions,
  appKeys,
  replaceReview,
  seedReviewTranslation,
  upsertReviewReply,
  workspaceReviewKeys,
  workspaceReviewsOptions,
} from "./queries";
import {
  readBetweenSaves,
  REVIEW_REPLY_SAVE,
  REVIEW_REPLY_STORE,
} from "./review-queue-reads";
import type { ReviewQueuePages } from "./review-queue-cache";

const APP = "app-1";
const ISO = "2026-12-01T00:00:00.000Z";
const REVIEW: ReviewItem = {
  id: "rev-1",
  reviewId: "store-rev-1",
  userName: null,
  score: 1,
  title: null,
  text: "Broken",
  version: null,
  reviewedAt: ISO,
  repliedAt: null,
  replyText: null,
  reply: null,
};
const REPLY: ReviewReplyItem = {
  text: "Thanks",
  tone: null,
  model: null,
  generatedAt: null,
  updatedAt: ISO,
  repliedAt: null,
};
const COUNTS = { needsReply: 1, drafted: 0, replied: 0, updated: 0 };
const QUEUE_KEY = workspaceReviewKeys.list({
  replyState: ["needs_reply", "updated"],
});
const LIST_KEY = appKeys.reviews(APP, {});

function stubFetch(body: unknown): URLSearchParams[] {
  const queries: URLSearchParams[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    queries.push(new URL(String(input), "http://localhost").searchParams);
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  });
  return queries;
}

function seededClient(): QueryClient {
  const client = new QueryClient();
  client.setQueryData<ReviewList>(LIST_KEY, {
    reviews: [REVIEW],
    total: 1,
    versions: [],
    counts: COUNTS,
  });
  client.setQueryData<ReviewQueuePages>(QUEUE_KEY, {
    pages: [
      {
        reviews: [
          {
            ...REVIEW,
            app: {
              id: APP,
              name: "Nimbus",
              iconUrl: null,
              store: "APP_STORE",
              storeAppId: "1",
              country: "us",
            },
          },
        ],
        nextCursor: null,
        counts: COUNTS,
      },
    ],
    pageParams: [undefined],
  });
  return client;
}

const cachedRows = (client: QueryClient) => [
  client.getQueryData<ReviewList>(LIST_KEY)?.reviews[0],
  client.getQueryData<ReviewQueuePages>(QUEUE_KEY)?.pages[0].reviews[0],
];

const cachedCounts = (client: QueryClient) => [
  client.getQueryData<ReviewList>(LIST_KEY)?.counts,
  client.getQueryData<ReviewQueuePages>(QUEUE_KEY)?.pages[0].counts,
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("workspaceReviewsOptions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps one key over midnight and asks for the new day", async () => {
    const queries = stubFetch({
      reviews: [],
      nextCursor: null,
      counts: COUNTS,
    });
    const client = new QueryClient();

    vi.setSystemTime(new Date("2026-12-17T23:59:00.000Z"));
    const before = workspaceReviewsOptions({ since: "90d", sort: "lowest" });
    await client.fetchInfiniteQuery(before);
    vi.setSystemTime(new Date("2026-12-18T00:01:00.000Z"));
    const after = workspaceReviewsOptions({ since: "90d", sort: "lowest" });
    await client.fetchInfiniteQuery({ ...after, staleTime: 0 });

    expect(after.queryKey).toEqual(before.queryKey);
    expect(queries.map((query) => query.get("from"))).toEqual([
      "2026-09-18",
      "2026-09-19",
    ]);
    expect(queries[0].has("since")).toBe(false);
    expect(queries[0].get("limit")).toBe(
      String(QUERY_BOUNDS.reviewsLimit.default),
    );
  });

  it("asks for no day when the period is any time", async () => {
    const queries = stubFetch({
      reviews: [],
      nextCursor: null,
      counts: COUNTS,
    });

    await new QueryClient().fetchInfiniteQuery(workspaceReviewsOptions({}));

    expect(queries[0].has("from")).toBe(false);
  });

  it("never loads the open queue again by itself", () => {
    expect(workspaceReviewsOptions({}).refetchOnReconnect).toBe(false);
  });
});

describe("a page that loads while a reply is saved", () => {
  const COUNTED = (needsReply: number) => ({
    reviews: [],
    nextCursor: null,
    counts: { ...COUNTS, needsReply },
  });
  const QUEUE = workspaceReviewsOptions({
    replyState: ["needs_reply", "updated"],
  });

  function holdFetch() {
    const answers: ((body: unknown) => void)[] = [];
    vi.stubGlobal(
      "fetch",
      () =>
        new Promise<Response>((resolve) =>
          answers.push((body) =>
            resolve(
              new Response(JSON.stringify(body), {
                status: 200,
                headers: { "content-type": "application/json" },
              }),
            ),
          ),
        ),
    );
    return answers;
  }

  function startSave(
    client: QueryClient,
    mutationKey: MutationKey = REVIEW_REPLY_SAVE,
  ) {
    const saved = Promise.withResolvers<void>();
    const done = client
      .getMutationCache()
      .build(client, {
        mutationKey,
        mutationFn: () => saved.promise,
      })
      .execute(undefined);
    return () => {
      saved.resolve();
      return done;
    };
  }

  function loadMore(client: QueryClient) {
    client.setQueryData<ReviewQueuePages>(
      QUEUE_KEY,
      (pages) =>
        pages && {
          ...pages,
          pages: pages.pages.map((page) => ({ ...page, nextCursor: "next" })),
        },
    );
    return new InfiniteQueryObserver(client, {
      ...QUEUE,
      enabled: false,
    }).fetchNextPage();
  }

  it("keeps the saved reply on the loaded rows", async () => {
    const answers = holdFetch();
    const client = seededClient();
    const loading = loadMore(client);
    await vi.waitFor(() => expect(answers).toHaveLength(1));

    upsertReviewReply(client, APP, REVIEW, REPLY);
    answers[0](COUNTED(0));
    await loading;

    const pages = client.getQueryData<ReviewQueuePages>(QUEUE_KEY)?.pages;
    expect(pages).toHaveLength(2);
    expect(pages?.[0].reviews[0].reply).toEqual(REPLY);
  });

  it("asks for the page only after a running save", async () => {
    const answers = holdFetch();
    const client = seededClient();
    const finishSave = startSave(client);
    const loading = loadMore(client);

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(answers).toHaveLength(0);
    await finishSave();
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    answers[0](COUNTED(0));
    await loading;
  });

  it("asks again when a post or a draft ended before the page arrived", async () => {
    const answers = holdFetch();
    const client = seededClient();
    const finishPost = startSave(client, REVIEW_REPLY_STORE);
    const loading = loadMore(client);
    await vi.waitFor(() => expect(answers).toHaveLength(1));

    await finishPost();
    answers[0](COUNTED(7));
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1](COUNTED(6));
    await loading;

    expect(
      client.getQueryData<ReviewQueuePages>(QUEUE_KEY)?.pages[1].counts
        .needsReply,
    ).toBe(6);
  });

  it("does not wait for a slow post", async () => {
    const answers = holdFetch();
    const client = seededClient();
    const finishPost = startSave(client, REVIEW_REPLY_STORE);
    const loading = loadMore(client);
    await vi.waitFor(() => expect(answers).toHaveLength(1));

    answers[0](COUNTED(7));
    await loading;
    expect(answers).toHaveLength(1);
    await finishPost();
  });

  it("asks again when a save started just before the read", async () => {
    const client = seededClient();
    const read = vi.fn().mockResolvedValueOnce(7).mockResolvedValue(6);
    const reading = readBetweenSaves(client, read);
    const finishSave = startSave(client);
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await finishSave();

    await expect(reading).resolves.toBe(6);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("asks again when a save started before the page arrived", async () => {
    const answers = holdFetch();
    const client = seededClient();
    const loading = loadMore(client);
    await vi.waitFor(() => expect(answers).toHaveLength(1));

    const finishSave = startSave(client);
    answers[0](COUNTED(7));
    await finishSave();
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1](COUNTED(6));
    await loading;

    expect(
      client.getQueryData<ReviewQueuePages>(QUEUE_KEY)?.pages[1].counts
        .needsReply,
    ).toBe(6);
  });
});

describe("anyStoredReviewOptions", () => {
  it.each([
    [[REVIEW], true],
    [[], false],
  ])("asks for one review of any kind", async (reviews, expected) => {
    const queries = stubFetch({ reviews, nextCursor: null, counts: COUNTS });

    const list = await new QueryClient().fetchQuery(anyStoredReviewOptions);

    expect(Object.fromEntries(queries[0])).toEqual({ limit: "1" });
    expect(anyStoredReviewOptions.select?.(list)).toBe(expected);
  });
});

describe("a change on one review page", () => {
  it("a reply updates the list of its app and the queue", () => {
    const client = seededClient();

    upsertReviewReply(client, APP, REVIEW, REPLY);

    expect(cachedRows(client).map((row) => row?.reply)).toEqual([REPLY, REPLY]);
    expect(cachedCounts(client)).toEqual([
      { ...COUNTS, needsReply: 0, drafted: 1 },
      { ...COUNTS, needsReply: 0, drafted: 1 },
    ]);
  });

  it("a replaced review updates the list of its app and the queue", () => {
    const client = seededClient();
    const next = { ...REVIEW, reply: { ...REPLY, repliedAt: ISO } };

    replaceReview(client, APP, next, REVIEW);

    expect(cachedRows(client)).toEqual([
      next,
      expect.objectContaining({ ...next, app: expect.anything() }),
    ]);
    expect(cachedCounts(client)).toEqual([
      { ...COUNTS, needsReply: 0, replied: 1 },
      { ...COUNTS, needsReply: 0, replied: 1 },
    ]);
  });

  it("a translation updates the list of its app and the queue", () => {
    const client = seededClient();
    const translation: ReviewTranslation = {
      language: "en",
      sourceLanguage: "de",
      title: null,
      text: "Broken",
      translatedAt: ISO,
    };

    seedReviewTranslation(client, APP, REVIEW.id, translation);

    expect(cachedRows(client).map((row) => row?.translation)).toEqual([
      translation,
      translation,
    ]);
    expect(cachedCounts(client)).toEqual([COUNTS, COUNTS]);
  });

  it("leaves the probe for any stored review alone", () => {
    const client = seededClient();
    const probe = { reviews: [], nextCursor: null, counts: COUNTS };
    client.setQueryData(anyStoredReviewOptions.queryKey, probe);

    upsertReviewReply(client, APP, REVIEW, REPLY);

    expect(client.getQueryData(anyStoredReviewOptions.queryKey)).toBe(probe);
  });
});
