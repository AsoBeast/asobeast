"use client";

import {
  createContext,
  use,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { readBrowserZone, zoneStore } from "./viewer-zone";

const ViewerZoneContext = createContext("UTC");

export const browserZone = zoneStore(readBrowserZone);

export function ViewerZoneProvider({
  zone,
  children,
}: {
  zone: string;
  children: ReactNode;
}) {
  return <ViewerZoneContext value={zone}>{children}</ViewerZoneContext>;
}

export function useViewerZone(): string {
  const cookieZone = use(ViewerZoneContext);
  return useSyncExternalStore(
    browserZone.subscribe,
    browserZone.snapshot,
    () => cookieZone,
  );
}
