import { useRouter } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";

const PROBE_PATH = "/manifest.webmanifest";
const PROBE_LIMIT_MS = 3_000;

const listeners = new Set<() => void>();
let offline = false;
let newestCheck = 0;

function settle(next: boolean): void {
  if (next === offline) return;
  offline = next;
  for (const listener of listeners) listener();
}

async function serverAnswers(): Promise<boolean> {
  try {
    await fetch(PROBE_PATH, {
      method: "HEAD",
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_LIMIT_MS),
    });
    return true;
  } catch {
    return false;
  }
}

async function checkConnection(): Promise<void> {
  newestCheck += 1;
  const check = newestCheck;
  const unreachable = !navigator.onLine && !(await serverAnswers());
  if (check !== newestCheck) return;
  settle(unreachable && !navigator.onLine);
}

const recheck = () => void checkConnection();

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("online", recheck);
    window.addEventListener("offline", recheck);
    recheck();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("online", recheck);
    window.removeEventListener("offline", recheck);
  };
}

export const useOffline = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => offline,
    () => false,
  );

export function heldWhileOffline(): boolean {
  if (offline) recheck();
  return offline;
}

export function useOpenPage(): (href: string) => void {
  const router = useRouter();
  return useCallback(
    (href) => {
      if (!heldWhileOffline()) router.push(href);
    },
    [router],
  );
}
