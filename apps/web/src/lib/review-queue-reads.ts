import {
  replaceEqualDeep,
  type InfiniteData,
  type MutationKey,
  type QueryClient,
} from "@tanstack/react-query";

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

function writesEnded(
  client: QueryClient,
  keys: readonly MutationKey[],
): Promise<void> {
  if (!isRunning(client, keys)) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = client.getMutationCache().subscribe(() => {
      if (isRunning(client, keys)) return;
      stop();
      resolve();
    });
  });
}

export const repliesSaved = (client: QueryClient): Promise<void> =>
  writesEnded(client, [REVIEW_REPLY_SAVE]);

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
