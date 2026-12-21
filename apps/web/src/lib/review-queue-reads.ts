import {
  replaceEqualDeep,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";

const REVIEW_REPLY = ["review-reply"] as const;
export const REVIEW_REPLY_SAVE = [...REVIEW_REPLY, "save"] as const;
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

const isSaving = (client: QueryClient): boolean =>
  client.isMutating({ mutationKey: REVIEW_REPLY_SAVE }) > 0;

function repliesSaved(client: QueryClient): Promise<void> {
  if (!isSaving(client)) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = client.getMutationCache().subscribe(() => {
      if (isSaving(client)) return;
      stop();
      resolve();
    });
  });
}

const endedWrites = (client: QueryClient) =>
  client.getMutationCache().findAll({
    mutationKey: REVIEW_REPLY,
    predicate: ({ state }) => state.status !== "pending",
  });

export async function readBetweenSaves<T>(
  client: QueryClient,
  read: () => Promise<T>,
): Promise<T> {
  await repliesSaved(client);
  const before = new Set(endedWrites(client));
  const answer = await read();
  const untouched =
    !isSaving(client) &&
    endedWrites(client).every((write) => before.has(write));
  return untouched ? answer : readBetweenSaves(client, read);
}
