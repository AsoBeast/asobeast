import type { QueryClient, QueryKey } from "@tanstack/react-query";

export interface SettledReads {
  subscribe: (onChange: () => void) => () => void;
  read: () => boolean;
}

export function settledReads(
  client: QueryClient,
  keys: readonly QueryKey[],
): SettledReads {
  const waiting = new Set(keys);

  const observe = (): void => {
    for (const key of keys) {
      const status = client.getQueryState(key)?.status;
      if (status === "pending") waiting.add(key);
      else if (status !== undefined) waiting.delete(key);
    }
  };
  observe();

  const read = (): boolean => waiting.size === 0;

  return {
    read,
    subscribe: (onChange) => {
      const update = () => {
        const before = read();
        observe();
        if (read() !== before) onChange();
      };
      const stop = client.getQueryCache().subscribe(update);
      update();
      return stop;
    },
  };
}
