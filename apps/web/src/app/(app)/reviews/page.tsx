import { Suspense } from "react";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { ReviewQueue } from "@/components/reviews/queue/ReviewQueue";
import { ReviewQueueSkeleton } from "@/components/reviews/queue/ReviewQueueStates";
import { queueFilters, queueView } from "@/components/reviews/queue/queue-view";
import { getQueryClient } from "@/lib/get-query-client";
import { workspaceReviewsOptions } from "@/lib/queries";
import { loadReviewQueueSearch } from "@/lib/search-params";

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const view = queueView(loadReviewQueueSearch(await searchParams));
  const queryClient = getQueryClient();
  await queryClient.prefetchInfiniteQuery(
    workspaceReviewsOptions(queueFilters(view)),
  );

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="page-wide flex flex-col gap-6">
        <Suspense fallback={<ReviewQueueSkeleton />}>
          <ReviewQueue />
        </Suspense>
      </div>
    </HydrationBoundary>
  );
}
