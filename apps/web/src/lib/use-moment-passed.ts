import { useCallback, useSyncExternalStore } from "react";

export const MAX_TIMER_MS = 2_147_483_647;

const instantOf = (instant: string | null): number =>
  instant === null ? Number.NaN : Date.parse(instant);

export const momentPassed = (instant: string | null, now: number): boolean =>
  instantOf(instant) <= now;

export function watchMoment(
  instant: string | null,
  notify: () => void,
): () => void {
  const at = instantOf(instant);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    const left = at - Date.now();
    if (!(left > 0)) return;
    timer = setTimeout(
      () => {
        if (at <= Date.now()) notify();
        else arm();
      },
      Math.min(left, MAX_TIMER_MS),
    );
  };
  arm();
  return () => clearTimeout(timer);
}

export function useMomentPassed(instant: string | null): boolean {
  const subscribe = useCallback(
    (notify: () => void) => watchMoment(instant, notify),
    [instant],
  );
  return useSyncExternalStore(
    subscribe,
    () => momentPassed(instant, Date.now()),
    () => false,
  );
}
