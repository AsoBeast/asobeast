import {
  replaceEqualDeep,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";

export const REVIEW_REPLY_MUTATION = ["review-reply"] as const;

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

function repliesSaved(client: QueryClient): Promise<void> {
  const saving = () =>
    client.isMutating({ mutationKey: REVIEW_REPLY_MUTATION }) > 0;
  if (!saving()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = client.getMutationCache().subscribe(() => {
      if (saving()) return;
      stop();
      resolve();
    });
  });
}

const replySaves = (client: QueryClient) =>
  client.getMutationCache().findAll({ mutationKey: REVIEW_REPLY_MUTATION });

export async function readBetweenSaves<T>(
  client: QueryClient,
  read: () => Promise<T>,
): Promise<T> {
  await repliesSaved(client);
  const before = new Set(replySaves(client));
  const answer = await read();
  return replySaves(client).every((save) => before.has(save))
    ? answer
    : readBetweenSaves(client, read);
}
