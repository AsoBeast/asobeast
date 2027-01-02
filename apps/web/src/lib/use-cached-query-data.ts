"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  notifyManager,
  useQueryClient,
  type InferDataFromTag,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";

export function subscribeToQueryCache(queryClient: QueryClient) {
  return (onChange: () => void) =>
    queryClient.getQueryCache().subscribe(notifyManager.batchCalls(onChange));
}

export function useQueryCacheValue<T>(
  read: (queryClient: QueryClient) => T,
): T | undefined {
  const queryClient = useQueryClient();
  const subscribe = useMemo(
    () => subscribeToQueryCache(queryClient),
    [queryClient],
  );
  return useSyncExternalStore(
    subscribe,
    () => read(queryClient),
    () => undefined,
  );
}

export const useCachedQueryData = <TKey extends QueryKey>(
  queryKey: TKey,
): InferDataFromTag<unknown, TKey> | undefined =>
  useQueryCacheValue((queryClient) => queryClient.getQueryData(queryKey));
