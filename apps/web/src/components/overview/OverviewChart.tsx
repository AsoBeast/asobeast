"use client";

import { Suspense, useDeferredValue, type ReactNode } from "react";
import { useQueryState } from "nuqs";
import { useKeywordScope } from "@/components/app-detail/use-market";
import { ChartSkeleton } from "@/components/charts/ChartStates";
import { CompetitorReleasesToggle } from "@/components/charts/CompetitorReleases";
import { SectionBoundary } from "@/components/layout/SectionBoundary";
import { CHART_ERROR_HEIGHT, CHART_HEIGHT } from "@/components/charts/theme";
import { CardContent } from "@/components/ui/card";
import { RangePicker } from "@/components/rankings/RangePicker";
import { PeerComparisonHelp } from "@/components/visibility/PeerComparisonHelp";
import { ShareOfVoiceHelp } from "@/components/visibility/ShareOfVoiceHelp";
import { VisibilityHelp } from "@/components/visibility/VisibilityHelp";
import { VISIBILITY_RANGES, type VisibilityRange } from "@/lib/ranges";
import {
  showsPeers,
  visibilityRangeParser,
  type VisibilityView,
} from "@/lib/search-params";
import { PeerComparisonChart } from "./PeerComparisonChart";
import { RankBandsChart } from "./RankBandsChart";
import { RatingTrendChart } from "./RatingTrendChart";
import { Top10ViewSwitch } from "./Top10ViewSwitch";
import { overviewTitle, useTop10View } from "./use-overview-view";
import { ShareOfVoiceChart } from "./ShareOfVoiceChart";
import { VisibilityAreaChart } from "./VisibilityAreaChart";
import { VisibilityShare } from "./VisibilityShare";

interface ChartView {
  help?: ReactNode;
  scoped: boolean;
  Chart: (props: { id: string; range: VisibilityRange }) => ReactNode;
}

const OVERVIEW_CHARTS: Record<VisibilityView, ChartView> = {
  visibility: {
    help: <VisibilityHelp />,
    scoped: true,
    Chart: VisibilityAreaChart,
  },
  share: {
    help: <ShareOfVoiceHelp />,
    scoped: true,
    Chart: ShareOfVoiceChart,
  },
  top10: {
    scoped: true,
    Chart: RankBandsChart,
  },
  rating: {
    scoped: false,
    Chart: RatingTrendChart,
  },
};

const PEER_CHART: ChartView = {
  help: <PeerComparisonHelp />,
  scoped: true,
  Chart: PeerComparisonChart,
};

function chartScope(
  scoped: boolean,
  market: string | undefined,
  readsHome: boolean,
): string {
  if (!scoped || !market) return "";
  return readsHome
    ? ` · ${market.toUpperCase()}, home market`
    : ` · ${market.toUpperCase()}`;
}

export function OverviewChart({
  id,
  view,
}: {
  id: string;
  view: VisibilityView;
}) {
  const { country, home } = useKeywordScope(id);
  const [range, setRange] = useQueryState("range", visibilityRangeParser);
  const { comparable, top10View: requestedTop10View } = useTop10View(id);
  const shownRange = useDeferredValue(range);
  const shownView = useDeferredValue(view);
  const shownTop10View = useDeferredValue(requestedTop10View);
  const peers = showsPeers(shownView, shownTop10View);
  const { help, scoped, Chart } = peers
    ? PEER_CHART
    : OVERVIEW_CHARTS[shownView];
  const title = overviewTitle(shownView, shownTop10View);
  const readsHome = peers && !country;
  const scope = chartScope(scoped, readsHome ? home : country, readsHome);
  const pending =
    shownView !== view ||
    shownRange !== range ||
    shownTop10View !== requestedTop10View;

  return (
    <CardContent
      aria-busy={pending || undefined}
      className="flex flex-col gap-2 border-t border-border pt-3 pb-4"
    >
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-1 text-label font-medium text-muted-foreground">
          <h2>{`${title}${scope}`}</h2>
          {help}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {shownView === "visibility" ? (
            <>
              <VisibilityShare id={id} range={range} />
              <CompetitorReleasesToggle id={id} />
            </>
          ) : null}
          {comparable && shownView === "top10" ? <Top10ViewSwitch /> : null}
          <RangePicker
            presets={VISIBILITY_RANGES}
            value={range}
            onChange={setRange}
          />
        </div>
      </div>
      <SectionBoundary
        title="This chart could not be loaded"
        subject={[title, scope, shownRange].join()}
        layout="embedded"
        className={CHART_ERROR_HEIGHT}
      >
        <Suspense fallback={<ChartSkeleton height={CHART_HEIGHT.tall} />}>
          <Chart id={id} range={shownRange} />
        </Suspense>
      </SectionBoundary>
    </CardContent>
  );
}
