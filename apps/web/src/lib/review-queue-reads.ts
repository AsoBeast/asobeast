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

const isRunning = (client: QueryClient, keys: readonly MutationKey[]) =>
  keys.some((mutationKey) => client.isMutating({ mutationKey }) > 0);

const writesEnded = (client: QueryClient, keys: readonly MutationKey[]) =>
  mutationsReach(client, () => !isRunning(client, keys));

export const repliesSaved = (client: QueryClient): Promise<void> =>
  writesEnded(client, [REVIEW_REPLY_SAVE]);

const markedBy = ({ state }: Mutation) =>
  state.variables as readonly ReviewItem[];

export function earlierMarksEnded(
  client: QueryClient,
  reviews: readonly ReviewItem[],
): Promise<void> {
  const ids = new Set(reviews.map(({ id }) => id));
  const running = client
    .getMutationCache()
    .findAll({ mutationKey: REVIEW_REPLY_BULK, status: "pending" });
  const own = running.findIndex((mark) => markedBy(mark) === reviews);
  const earlier = running
    .slice(0, own)
    .filter((mark) => markedBy(mark).some(({ id }) => ids.has(id)));
  return mutationsReach(client, () =>
    earlier.every(({ state }) => state.status !== "pending"),
  );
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
  await writesEnded(client, AWAITED_BY_READS);
  const before = new Set(endedWrites(client));
  const answer = await read();
  const untouched =
    !isRunning(client, AWAITED_BY_READS) &&
    endedWrites(client).every((write) => before.has(write));
  return untouched ? answer : readBetweenSaves(client, read);
}
