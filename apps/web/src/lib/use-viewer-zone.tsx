"use client";

import {
  createContext,
  use,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { ClockFormat } from "@asobeast/shared";
import { TWELVE_HOUR } from "./format";
import {
  browserValueStore,
  readBrowserClock,
  readBrowserZone,
} from "./viewer-zone";

interface CookieTime {
  zone: string;
  clock: ClockFormat;
}

const CookieTimeContext = createContext<CookieTime>({
  zone: "UTC",
  clock: TWELVE_HOUR,
});

export const browserZone = browserValueStore(readBrowserZone);
export const browserClock = browserValueStore(readBrowserClock);

export function ViewerZoneProvider({
  zone,
  clock,
  children,
}: CookieTime & { children: ReactNode }) {
  return (
    <CookieTimeContext value={{ zone, clock }}>{children}</CookieTimeContext>
  );
}

export function useViewerZone(): string {
  const { zone } = use(CookieTimeContext);
  return useSyncExternalStore(
    browserZone.subscribe,
    browserZone.snapshot,
    () => zone,
  );
}

export function useClockFormat(): ClockFormat {
  const { clock } = use(CookieTimeContext);
  return useSyncExternalStore(
    browserClock.subscribe,
    browserClock.snapshot,
    () => clock,
  );
}
