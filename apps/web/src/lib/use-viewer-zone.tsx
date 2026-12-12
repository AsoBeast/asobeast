"use client";

import {
  createContext,
  use,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  hashKey,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { AuthUser, ClockFormat } from "@asobeast/shared";
import { TWELVE_HOUR } from "./format";
import { authMeKey } from "./queries";
import {
  effectiveClock,
  effectiveZone,
  NO_TIME_PREFERENCE,
  timePreferenceOf,
  type TimePreference,
} from "./time-preference";
import {
  browserValueStore,
  readBrowserClock,
  readBrowserZone,
} from "./viewer-zone";

interface ServerTime {
  zone: string;
  zoneKnown: boolean;
  clock: ClockFormat;
  preferred: TimePreference;
}

interface StoredTimeStore {
  subscribe: (listener: () => void) => () => void;
  snapshot: () => TimePreference | null;
}

const ServerTimeContext = createContext<ServerTime>({
  zone: "UTC",
  zoneKnown: false,
  clock: TWELVE_HOUR,
  preferred: NO_TIME_PREFERENCE,
});

const StoredTimeContext = createContext<StoredTimeStore | null>(null);

const AUTH_ME_HASH = hashKey(authMeKey);

const subscribeToNothing = () => () => {};

export const browserZone = browserValueStore(readBrowserZone);
export const browserClock = browserValueStore(readBrowserClock);

function storedTimeStore(client: QueryClient): StoredTimeStore {
  let user: AuthUser | undefined;
  let preference: TimePreference | null = null;
  return {
    subscribe: (listener) =>
      client.getQueryCache().subscribe(({ query }) => {
        if (query.queryHash === AUTH_ME_HASH) listener();
      }),
    snapshot: () => {
      const cached = client.getQueryData<AuthUser>(authMeKey);
      if (cached !== user) {
        user = cached;
        preference = cached ? timePreferenceOf(cached) : null;
      }
      return preference;
    },
  };
}

export function ViewerZoneProvider({
  zone,
  zoneKnown = true,
  clock,
  preferred = NO_TIME_PREFERENCE,
  children,
}: Omit<ServerTime, "preferred" | "zoneKnown"> & {
  zoneKnown?: boolean;
  preferred?: TimePreference;
  children: ReactNode;
}) {
  const { timeZone, clockFormat } = preferred;
  const value = useMemo<ServerTime>(
    () => ({ zone, zoneKnown, clock, preferred: { timeZone, clockFormat } }),
    [zone, zoneKnown, clock, timeZone, clockFormat],
  );
  return <ServerTimeContext value={value}>{children}</ServerTimeContext>;
}

export function PreferredTimeProvider({
  preferred,
  children,
}: {
  preferred: TimePreference;
  children: ReactNode;
}) {
  const { zone, zoneKnown, clock } = use(ServerTimeContext);
  return (
    <ViewerZoneProvider
      zone={zone}
      zoneKnown={zoneKnown}
      clock={clock}
      preferred={preferred}
    >
      {children}
    </ViewerZoneProvider>
  );
}

export function StoredTimeProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [store] = useState(() => storedTimeStore(client));
  return <StoredTimeContext value={store}>{children}</StoredTimeContext>;
}

export function useStoredTime(): TimePreference {
  const { preferred } = use(ServerTimeContext);
  const store = use(StoredTimeContext);
  return useSyncExternalStore(
    store?.subscribe ?? subscribeToNothing,
    () => store?.snapshot() ?? preferred,
    () => preferred,
  );
}

export function useViewerZone(): string {
  const { zone, preferred } = use(ServerTimeContext);
  const stored = useStoredTime();
  return useSyncExternalStore(
    browserZone.subscribe,
    () => effectiveZone(stored.timeZone, browserZone.snapshot()),
    () => effectiveZone(preferred.timeZone, zone),
  );
}

export function useClockFormat(): ClockFormat {
  const { clock, preferred } = use(ServerTimeContext);
  const stored = useStoredTime();
  return useSyncExternalStore(
    browserClock.subscribe,
    () => effectiveClock(stored.clockFormat, browserClock.snapshot()),
    () => preferred.clockFormat ?? clock,
  );
}

export function useBrowserZone(): string | null {
  const { zone, zoneKnown } = use(ServerTimeContext);
  return useSyncExternalStore(
    browserZone.subscribe,
    browserZone.snapshot,
    () => (zoneKnown ? zone : null),
  );
}

export function useBrowserClock(): ClockFormat {
  const { clock } = use(ServerTimeContext);
  return useSyncExternalStore(
    browserClock.subscribe,
    browserClock.snapshot,
    () => clock,
  );
}

export function useZoneNow(): () => string {
  const { preferred } = use(ServerTimeContext);
  const store = use(StoredTimeContext);
  return useCallback(
    () =>
      effectiveZone(
        (store?.snapshot() ?? preferred).timeZone,
        browserZone.snapshot(),
      ),
    [store, preferred],
  );
}
