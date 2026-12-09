"use client";

import { useEffect, useSyncExternalStore } from "react";
import { browserClock, browserZone } from "@/lib/use-viewer-zone";
import { clockCookieToWrite, zoneCookieToWrite } from "@/lib/viewer-zone";

const nothingOnTheServer = () => null;

export function ViewerZoneCookie() {
  const zone = useSyncExternalStore(
    browserZone.subscribe,
    browserZone.snapshot,
    nothingOnTheServer,
  );
  const clock = useSyncExternalStore(
    browserClock.subscribe,
    browserClock.snapshot,
    nothingOnTheServer,
  );

  useEffect(() => {
    if (zone === null || clock === null) return;
    for (const next of [
      zoneCookieToWrite(document.cookie, zone),
      clockCookieToWrite(document.cookie, clock),
    ]) {
      if (next) document.cookie = next;
    }
  }, [zone, clock]);

  return null;
}
