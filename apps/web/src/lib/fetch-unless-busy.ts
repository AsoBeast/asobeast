import type {
  FetchQueryOptions,
  QueryClient,
  QueryKey,
} from "@tanstack/react-query";
import { refusedWithWait } from "@/lib/query-retry";

export async function fetchUnlessBusy<T, K extends QueryKey>(
  client: QueryClient,
  options: FetchQueryOptions<T, Error, T, K>,
): Promise<T | null> {
  try {
    return await client.fetchQuery(options);
  } catch (error) {
    if (refusedWithWait(error)) return null;
    throw error;
  }
}
