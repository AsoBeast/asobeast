"use client";

import { useState } from "react";
import type { PeerComparisonApp } from "@asobeast/shared";
import { AppIcon } from "@/components/AppIcon";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { formatPoints } from "./peer-sentence";

const TAG =
  "inline-flex min-h-[18px] max-w-full items-center rounded-sm border border-border px-1 text-tick font-medium text-muted-foreground";

const LIST_ICON = 16;

function leftOutReason(peer: PeerComparisonApp): string | null {
  if (peer.pooled) return null;
  return peer.sameDeveloper
    ? "Same developer, not in the peers' line"
    : "Too few shared keywords for the peers' line";
}

function showLabel(
  peers: readonly PeerComparisonApp[],
  hasLine: boolean,
): string {
  const pooled = peers.filter((peer) => peer.pooled).length;
  const noun = pooled === peers.length ? "peer" : "app";
  const shown = `Show the ${peers.length} ${noun}${peers.length === 1 ? "" : "s"}`;
  return hasLine && pooled < peers.length
    ? `${shown}, ${pooled} in the peers' line`
    : shown;
}

function byPoolThenKeywords(a: PeerComparisonApp, b: PeerComparisonApp) {
  return Number(b.pooled) - Number(a.pooled) || b.keywords - a.keywords;
}

function PeerRow({ peer }: { peer: PeerComparisonApp }) {
  const reason = leftOutReason(peer);
  return (
    <li className="flex items-center gap-2 py-1.5 text-dense">
      <AppIcon src={peer.iconUrl} size={LIST_ICON} />
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="wrap-anywhere">{peer.title ?? peer.storeAppId}</span>
        {peer.competitorId ? <span className={TAG}>Competitor</span> : null}
        {reason ? <span className={TAG}>{reason}</span> : null}
      </span>
      <span
        className={cn(
          "numeric shrink-0",
          peer.pooled ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {peer.change === null ? "No change shown" : formatPoints(peer.change)}
      </span>
    </li>
  );
}

export function PeerList({
  peers,
  hasLine,
}: {
  peers: PeerComparisonApp[];
  hasLine: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (peers.length === 0) return null;
  const ordered = [...peers].sort(byPoolThenKeywords);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="-ml-2 print:hidden">
          {open ? "Hide the peers" : showLabel(peers, hasLine)}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul
          aria-label="Peers and the change in their top 10 share"
          className="divide-y divide-border"
        >
          {ordered.map((peer) => (
            <PeerRow key={peer.storeAppId} peer={peer} />
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
