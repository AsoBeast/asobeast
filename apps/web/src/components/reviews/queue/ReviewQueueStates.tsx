import Link from "next/link";
import { PANEL_HEADER } from "@/components/layout/panel-classes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ANY_TIME } from "@/lib/search-params";
import {
  LedeSkeleton,
  ReplyStatsSkeleton,
  ReviewsListSkeleton,
} from "../skeletons";
import {
  CLEARED_QUEUE,
  periodWords,
  type EmptyQueue,
  type EmptyTab,
  type ReviewQueueView,
} from "./queue-view";
import type { QueueViewChange } from "./use-queue-view";

export type LeaveEmptyQueue = (
  change: QueueViewChange,
  button: HTMLElement,
) => void;

const EMPTY_STATE = "px-4 py-12";

const EMPTY_TAB_WORDS: Record<EmptyTab, { title: string; body: string }> = {
  "all-answered": {
    title: "Nothing left to answer",
    body: "Every review of this period has a reply or a saved draft.",
  },
  "no-drafts": {
    title: "No drafts",
    body: "No review of this period has a saved draft.",
  },
  "none-replied": {
    title: "Nothing replied yet",
    body: "No review of this period has a current reply. One edited after your reply is under To answer.",
  },
};

export function ReviewQueueSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading reviews"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-2">
        <div className="text-title">
          <Skeleton shape="text" className="inline-block w-28 align-middle" />
        </div>
        <LedeSkeleton />
      </div>
      <Card>
        <CardHeader className={PANEL_HEADER}>
          <Skeleton className="h-8 w-80 max-w-full" />
        </CardHeader>
        <CardContent className="px-0">
          <ReplyStatsSkeleton />
          <ReviewsListSkeleton />
        </CardContent>
      </Card>
    </div>
  );
}

export function ReviewQueueEmpty({
  reason,
  since,
  onChange,
}: {
  reason: EmptyQueue;
  since: ReviewQueueView["since"];
  onChange: LeaveEmptyQueue;
}) {
  switch (reason) {
    case "no-apps":
      return (
        <EmptyState
          className={EMPTY_STATE}
          title="No apps yet"
          body="Reviews show up here once you track an app."
          action={
            <Button asChild variant="outline">
              <Link href="/">Add an app</Link>
            </Button>
          }
        />
      );
    case "no-reviews":
      return (
        <EmptyState
          className={EMPTY_STATE}
          title="No reviews stored yet"
          body="Reviews appear after the next daily sync."
        />
      );
    case "nothing-recent":
      return (
        <EmptyState
          className={EMPTY_STATE}
          title={`Nothing in the ${periodWords(since).toLowerCase()}`}
          body="Older reviews may still wait for an answer."
          action={
            <Button
              variant="outline"
              onClick={(event) =>
                onChange({ since: ANY_TIME }, event.currentTarget)
              }
            >
              Look at any time
            </Button>
          }
        />
      );
    case "no-match":
      return (
        <EmptyState
          className={EMPTY_STATE}
          title="No reviews match these filters"
          body="Nothing stored matches the chosen app, store, folder, rating, period and status."
          action={
            <Button
              variant="outline"
              onClick={(event) => onChange(CLEARED_QUEUE, event.currentTarget)}
            >
              Clear filters
            </Button>
          }
        />
      );
    default:
      return (
        <EmptyState
          className={EMPTY_STATE}
          {...EMPTY_TAB_WORDS[reason]}
          action={
            <Button
              variant="outline"
              onClick={(event) =>
                onChange({ queue: "all" }, event.currentTarget)
              }
            >
              Show all reviews
            </Button>
          }
        />
      );
  }
}
