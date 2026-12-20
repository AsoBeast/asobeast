import type { InfiniteData } from "@tanstack/react-query";
import {
  replyStateOf,
  type ReviewItem,
  type WorkspaceReviewItem,
  type WorkspaceReviewList,
} from "@asobeast/shared";
import { moved } from "./review-reply-cache";

export type ReviewQueuePages = InfiniteData<
  WorkspaceReviewList,
  string | undefined
>;

export function queuedReviews(
  pages: Pick<ReviewQueuePages, "pages">,
): WorkspaceReviewItem[] {
  const rows = new Map<string, WorkspaceReviewItem>();
  for (const { reviews } of pages.pages) {
    for (const row of reviews) {
      if (!rows.has(row.id)) rows.set(row.id, row);
    }
  }
  return [...rows.values()];
}

export const latestCounts = ({
  pages,
}: Pick<ReviewQueuePages, "pages">): WorkspaceReviewList["counts"] =>
  pages[pages.length - 1].counts;

export function withQueuedReview(
  pages: ReviewQueuePages,
  next: ReviewItem,
): ReviewQueuePages {
  const cached = queuedReviews(pages).find((row) => row.id === next.id);
  if (!cached) return pages;
  const row: WorkspaceReviewItem = { ...next, app: cached.app };
  const from = replyStateOf(cached);
  const to = replyStateOf(next);
  return {
    ...pages,
    pages: pages.pages.map((page) => ({
      ...page,
      reviews: page.reviews.map((each) => (each.id === next.id ? row : each)),
      counts: moved(page.counts, from, to),
    })),
  };
}
