import { useSyncExternalStore } from "react";

interface SettledStore {
  subscribe(onStoreChange: () => void): () => void;
  settled(): boolean;
}

export function settledStore(
  whenIdle: (callback: () => void) => void,
): SettledStore {
  let settled = false;
  let scheduled = false;
  const listeners = new Set<() => void>();

  const settle = () => {
    settled = true;
    for (const listener of listeners) listener();
    listeners.clear();
  };

  return {
    subscribe(onStoreChange) {
      if (settled) return () => {};
      listeners.add(onStoreChange);
      if (!scheduled) {
        scheduled = true;
        whenIdle(settle);
      }
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    settled: () => settled,
  };
}

function whenBrowserIdle(callback: () => void): void {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(callback);
  } else {
    window.setTimeout(callback);
  }
}

const page = settledStore(whenBrowserIdle);

export function usePageSettled(): boolean {
  return useSyncExternalStore(page.subscribe, page.settled, () => false);
}
