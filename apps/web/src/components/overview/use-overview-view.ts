"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { useQueryState } from "nuqs";
import type { AppSummary, ShareOfVoice } from "@asobeast/shared";
import { useKeywordScope } from "@/components/app-detail/use-market";
import { appDetailOptions, appSummaryOptions } from "@/lib/queries";
import {
  showsPeers,
  top10ViewParser,
  visibilityViewParser,
  type Top10View,
  type VisibilityView,
} from "@/lib/search-params";

export const OVERVIEW_VIEW_TITLES: Record<VisibilityView, string> = {
  visibility: "Search visibility",
  share: "Share of voice",
  top10: "Tracked keywords by rank band",
  rating: "Rating on the home listing",
};

export function overviewTitle(
  view: VisibilityView,
  top10View: Top10View,
): string {
  return showsPeers(view, top10View)
    ? "Top 10 share against peers"
    : OVERVIEW_VIEW_TITLES[view];
}

export function useTop10View(id: string): {
  comparable: boolean;
  top10View: Top10View;
} {
  const [top10View] = useQueryState("top10", top10ViewParser);
  const { data: app } = useSuspenseQuery(appDetailOptions(id));
  const comparable = !app.isCompetitor;
  return { comparable, top10View: comparable ? top10View : "bands" };
}

const UNMEASURED_SHARE: ShareOfVoice = {
  current: null,
  delta7d: null,
  competitors: 0,
};

export function useOverviewView(id: string): {
  summary: AppSummary;
  share: ShareOfVoice;
  view: VisibilityView;
  select: (view: VisibilityView) => void;
} {
  const { country } = useKeywordScope(id);
  const { data: summary } = useSuspenseQuery(appSummaryOptions(id, country));
  const [view, setView] = useQueryState("visView", visibilityViewParser);
  return {
    summary,
    share: summary.shareOfVoice ?? UNMEASURED_SHARE,
    view,
    select: (next) => void setView(next),
  };
}
