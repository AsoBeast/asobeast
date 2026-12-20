import { ReviewQueueSkeleton } from "@/components/reviews/queue/ReviewQueueStates";

export default function Loading() {
  return (
    <div className="page-wide flex flex-col gap-6">
      <ReviewQueueSkeleton />
    </div>
  );
}
