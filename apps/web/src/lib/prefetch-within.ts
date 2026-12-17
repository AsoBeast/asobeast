import type {
  FetchQueryOptions,
  QueryClient,
  QueryKey,
} from "@tanstack/react-query";

export async function prefetchWithin<T, K extends QueryKey>(
  client: QueryClient,
  options: FetchQueryOptions<T, Error, T, K>,
  waitMs: number,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      client.removeQueries({ queryKey: options.queryKey, exact: true });
      resolve();
    }, waitMs);
  });
  try {
    await Promise.race([client.prefetchQuery(options), late]);
  } finally {
    clearTimeout(timer);
  }
}
