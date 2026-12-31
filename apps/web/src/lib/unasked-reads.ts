import type { Query, QueryClient } from "@tanstack/react-query";
import { missedItsTurn } from "@/lib/query-retry";

const nothingAskedFor = (query: Query) =>
  query.options.queryFn === undefined && query.state.data === undefined;

export function forgetUnaskedReads(client: QueryClient): void {
  const cache = client.getQueryCache();
  cache.subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "failed") return;
    if (nothingAskedFor(event.query) && missedItsTurn(event.action.error)) {
      cache.remove(event.query);
    }
  });
}
