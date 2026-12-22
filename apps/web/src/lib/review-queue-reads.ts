import {
  replaceEqualDeep,
  type InfiniteData,
  type Mutation,
  type MutationKey,
  type QueryClient,
} from "@tanstack/react-query";
import type { ReviewItem } from "@asobeast/shared";

const REVIEW_REPLY = ["review-reply"] as const;
export const REVIEW_REPLY_SAVE = [...REVIEW_REPLY, "save"] as const;
export const REVIEW_REPLY_BULK = [...REVIEW_REPLY, "bulk"] as const;
export const REVIEW_REPLY_STORE = [...REVIEW_REPLY, "store"] as const;
export const REVIEW_REPLY_DRAFT = [...REVIEW_REPLY, "draft"] as const;

const isPaged = (data: unknown): data is InfiniteData<unknown> =>
  typeof data === "object" &&
  data !== null &&
  "pages" in data &&
  Array.isArray(data.pages);

export function keepLoadedPages(loaded: unknown, fetched: unknown): unknown {
  const addsOnePage =
    isPaged(loaded) &&
    isPaged(fetched) &&
    fetched.pages.length === loaded.pages.length + 1;
  return replaceEqualDeep(
    loaded,
    addsOnePage
      ? { ...fetched, pages: [...loaded.pages, ...fetched.pages.slice(-1)] }
      : fetched,
  );
}

const isRunning = (client: QueryClient, keys: readonly MutationKey[]) =>
  keys.some((mutationKey) => client.isMutating({ mutationKey }) > 0);

function mutationsReach(
  client: QueryClient,
  reached: () => boolean,
): Promise<void> {
  if (reached()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = client.getMutationCache().subscribe(() => {
      if (!reached()) return;
      stop();
      resolve();
    });
  });
}

const running = (client: QueryClient, mutationKey: MutationKey) =>
  client.getMutationCache().findAll({ mutationKey, status: "pending" });

const ended = (client: QueryClient, writes: readonly Mutation[]) =>
  mutationsReach(client, () =>
    writes.every(({ state }) => state.status !== "pending"),
  );

export interface BulkMark {
  reviews: readonly ReviewItem[];
  ready: Promise<unknown>;
}

const isBulkMark = (variables: unknown): variables is BulkMark =>
  typeof variables === "object" &&
  variables !== null &&
  "reviews" in variables &&
  Array.isArray(variables.reviews);

export const bulkMarksEnded = (client: QueryClient): Promise<void> =>
  ended(client, running(client, REVIEW_REPLY_BULK));

export function bulkMarkInTurn(
  client: QueryClient,
  reviews: readonly ReviewItem[],
): BulkMark {
  const ids = new Set(reviews.map(({ id }) => id));
  const sharesReview = ({ state: { variables } }: Mutation) =>
    isBulkMark(variables) && variables.reviews.some(({ id }) => ids.has(id));
  return {
    reviews,
    ready: ended(client, [
      ...running(client, REVIEW_REPLY_SAVE),
      ...running(client, REVIEW_REPLY_BULK).filter(sharesReview),
    ]),
  };
}

const AWAITED_BY_READS = [REVIEW_REPLY_SAVE, REVIEW_REPLY_BULK];

const endedWrites = (client: QueryClient) =>
  client.getMutationCache().findAll({
    mutationKey: REVIEW_REPLY,
    predicate: ({ state }) => state.status !== "pending",
  });

export async function readBetweenSaves<T>(
  client: QueryClient,
  read: () => Promise<T>,
): Promise<T> {
  await mutationsReach(client, () => !isRunning(client, AWAITED_BY_READS));
  const before = new Set(endedWrites(client));
  const answer = await read();
  const untouched =
    !isRunning(client, AWAITED_BY_READS) &&
    endedWrites(client).every((write) => before.has(write));
  return untouched ? answer : readBetweenSaves(client, read);
}
