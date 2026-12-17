import { Suspense } from "react";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { ActionCenter } from "@/components/actions/ActionCenter";
import { ActionCenterSkeleton } from "@/components/actions/skeletons";
import { SlowReadNote } from "@/components/layout/SlowReadNote";
import { getQueryClient } from "@/lib/get-query-client";
import { prefetchWithin } from "@/lib/prefetch-within";
import {
  actionActivityOptions,
  actionKeys,
  actionsOptions,
  actionSummaryOptions,
  portfolioOptions,
} from "@/lib/queries";
import {
  actionActivityScope,
  actionFiltersFrom,
  type ActionSearchParams,
} from "@/lib/action-filters";

const ICONS_WAIT_MS = 2_000;

export default async function ActionsPage({
  searchParams,
}: {
  searchParams: Promise<ActionSearchParams>;
}) {
  const filters = actionFiltersFrom(await searchParams);

  const queryClient = getQueryClient();
  void queryClient.prefetchQuery(actionSummaryOptions);
  void queryClient.prefetchQuery(actionActivityOptions(actionActivityScope()));
  void queryClient.prefetchQuery(actionsOptions(filters));
  await prefetchWithin(queryClient, portfolioOptions, ICONS_WAIT_MS);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="page-wide @container/actions flex flex-col gap-6">
        <Suspense fallback={<ActionCenterSkeleton />}>
          <ActionCenter />
        </Suspense>
        <SlowReadNote reads={[actionKeys.all]} />
      </div>
    </HydrationBoundary>
  );
}
