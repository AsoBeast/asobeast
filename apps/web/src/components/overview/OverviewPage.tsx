import { Suspense } from "react";
import type { AppDetail } from "@asobeast/shared";
import { ActionsSummaryCard } from "@/components/actions/ActionsSummaryCard";
import { MarketSwitcher } from "@/components/app-detail/MarketSwitcher";
import { PrintReportButton } from "@/components/app-detail/PrintReportButton";
import { AlertsNudge } from "@/components/onboarding/AlertsNudge";
import { FirstRunTimeline } from "@/components/onboarding/FirstRunTimeline";
import { CategoryRankCard } from "./CategoryRankCard";
import { CompetitorMovesCard } from "./CompetitorMovesCard";
import { CoverageCard } from "./CoverageCard";
import { FunnelCard } from "./FunnelCard";
import { MoversCard } from "./MoversCard";
import { RatingsByMarketCard } from "./RatingsByMarketCard";
import { StorePreviewCard } from "./StorePreviewCard";
import { OverviewReportHeader } from "./OverviewReportHeader";
import { OverviewPulse } from "./OverviewPulse";
import {
  CoverageCardSkeleton,
  FunnelCardSkeleton,
  OverviewMarketSkeleton,
  OverviewPulseSkeleton,
  SnapshotFactsSkeleton,
} from "./skeletons";
import { SPLIT_NARROW, SPLIT_ROW, SPLIT_WIDE } from "./layout-classes";
import {
  DoNextCardSkeleton,
  PortfolioMoversCardSkeleton,
} from "@/components/dashboard/skeletons";
import { SnapshotFacts } from "./SnapshotFacts";
import { ratesByMarket } from "@/lib/ratings-by-market";

export function OverviewPage({
  app,
  collapsed,
}: {
  app: AppDetail;
  collapsed: ReadonlySet<string>;
}) {
  const { id } = app;
  const byMarket = ratesByMarket(app.store);

  return (
    <div className="page-wide @container/overview flex flex-col gap-6">
      <Suspense fallback={null}>
        <OverviewReportHeader id={id} />
      </Suspense>

      <FirstRunTimeline id={id} />

      <AlertsNudge id={id} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Suspense fallback={<SnapshotFactsSkeleton />}>
          <SnapshotFacts id={id} />
        </Suspense>
        <div className="flex flex-wrap items-center gap-3">
          <Suspense fallback={<OverviewMarketSkeleton />}>
            <MarketSwitcher id={id} allowAll />
          </Suspense>
          <PrintReportButton />
        </div>
      </div>

      <Suspense fallback={<OverviewPulseSkeleton />}>
        <OverviewPulse id={id} />
      </Suspense>

      <div className={SPLIT_ROW}>
        <div className={SPLIT_WIDE}>
          <Suspense fallback={<PortfolioMoversCardSkeleton />}>
            <MoversCard id={id} />
          </Suspense>
        </div>
        <div className={SPLIT_NARROW}>
          <Suspense fallback={<DoNextCardSkeleton />}>
            <ActionsSummaryCard appId={id} />
          </Suspense>
          <Suspense fallback={<CoverageCardSkeleton />}>
            <CoverageCard id={id} />
          </Suspense>
          {app.isCompetitor ? null : (
            <StorePreviewCard id={id} collapsed={[...collapsed]} />
          )}
        </div>
      </div>

      {app.isCompetitor ? null : (
        <>
          <Suspense fallback={null}>
            <CompetitorMovesCard id={id} />
          </Suspense>
          <Suspense fallback={<FunnelCardSkeleton store={app.store} />}>
            <FunnelCard id={id} store={app.store} />
          </Suspense>
        </>
      )}

      {byMarket ? (
        <div className={SPLIT_ROW}>
          <div className={SPLIT_WIDE}>
            <CategoryRankCard id={id} />
          </div>
          <div className={SPLIT_NARROW}>
            <RatingsByMarketCard
              id={id}
              canTrack={!app.isCompetitor}
              collapsed={[...collapsed]}
            />
          </div>
        </div>
      ) : (
        <CategoryRankCard id={id} />
      )}
    </div>
  );
}
