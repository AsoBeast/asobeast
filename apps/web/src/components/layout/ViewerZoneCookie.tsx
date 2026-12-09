"use client";

import { useEffect, useSyncExternalStore } from "react";
import { browserZone } from "@/lib/use-viewer-zone";
import { zoneCookieToWrite } from "@/lib/viewer-zone";

export function ViewerZoneCookie() {
  const zone = useSyncExternalStore(
    browserZone.subscribe,
    browserZone.snapshot,
    () => null,
  );

  useEffect(() => {
    if (zone === null) return;
    const next = zoneCookieToWrite(document.cookie, zone);
    if (next) document.cookie = next;
  }, [zone]);

  return null;
}
