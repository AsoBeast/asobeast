"use client";

import { useEffect } from "react";
import { WifiOff } from "lucide-react";
import { StatusPill } from "@/components/layout/StatusPill";
import { heldWhileOffline, useOffline } from "@/lib/offline";
import { opensPageHere } from "@/lib/page-link";

const OFFLINE_NOTE = "You are offline. Pages open again once you reconnect.";

function holdPageLink(event: MouseEvent): void {
  const link =
    event.target instanceof Element ? event.target.closest("a") : null;
  if (!link) return;
  const opens = opensPageHere(
    event,
    {
      href: link.href,
      target: link.target,
      download: link.hasAttribute("download"),
    },
    window.location.href,
  );
  if (opens && heldWhileOffline()) event.preventDefault();
}

export function OfflineNotice() {
  const offline = useOffline();

  useEffect(() => {
    if (!offline) return;
    window.addEventListener("click", holdPageLink, true);
    return () => window.removeEventListener("click", holdPageLink, true);
  }, [offline]);

  return (
    <StatusPill
      text={offline ? OFFLINE_NOTE : null}
      icon={<WifiOff className="size-4 shrink-0" aria-hidden />}
    />
  );
}
