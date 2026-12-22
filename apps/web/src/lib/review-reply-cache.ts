import {
  replyStateOf,
  type ReviewItem,
  type ReviewList,
  type ReviewReplyCounts,
  type ReviewReplyItem,
  type ReviewReplyState,
} from "@asobeast/shared";
import type { ReviewFilters } from "./api";

export const COUNT_OF: Record<ReviewReplyState, keyof ReviewReplyCounts> = {
  needs_reply: "needsReply",
  drafted: "drafted",
  replied: "replied",
  updated: "updated",
};

const countedUnder = (review: ReviewItem, filters: ReviewFilters) =>
  (filters.score === undefined || filters.score === review.score) &&
  (!filters.version || filters.version === review.version) &&
  (!filters.from || (review.reviewedAt ?? "") >= filters.from);

export function moved(
  counts: ReviewReplyCounts,
  from: ReviewReplyState,
  to: ReviewReplyState,
): ReviewReplyCounts {
  if (from === to) return counts;
  return {
    ...counts,
    [COUNT_OF[from]]: Math.max(0, counts[COUNT_OF[from]] - 1),
    [COUNT_OF[to]]: counts[COUNT_OF[to]] + 1,
  };
}

const cachedRow = (list: ReviewList, review: ReviewItem) =>
  list.reviews.find((row) => row.id === review.id) ?? review;

export function withReviewRow(
  list: ReviewList,
  filters: ReviewFilters,
  next: ReviewItem,
  previous: ReviewItem = next,
): ReviewList {
  const cached = cachedRow(list, previous);
  if (!countedUnder(cached, filters)) return list;
  return {
    ...list,
    reviews: list.reviews.map((row) => (row.id === next.id ? next : row)),
    counts:
      list.counts &&
      moved(list.counts, replyStateOf(cached), replyStateOf(next)),
  };
}

export function withReviewReply(
  list: ReviewList,
  filters: ReviewFilters,
  review: ReviewItem,
  reply: ReviewReplyItem | null,
): ReviewList {
  const cached = cachedRow(list, review);
  return withReviewRow(list, filters, { ...cached, reply }, cached);
}

const EMPTY_REPLY = {
  text: "",
  tone: null,
  model: null,
  generatedAt: null,
} satisfies Partial<ReviewReplyItem>;

export function markedReply(
  reply: ReviewReplyItem | null | undefined,
  replied: boolean,
  at: string,
): ReviewReplyItem | null {
  if (!replied && !reply?.text) return null;
  return {
    ...(reply ?? EMPTY_REPLY),
    updatedAt: at,
    repliedAt: replied ? at : null,
  };
}

export function withChangedReply(
  list: ReviewList,
  filters: ReviewFilters,
  review: ReviewItem,
  change: (reply: ReviewItem["reply"]) => ReviewReplyItem | null,
): ReviewList {
  return withReviewReply(
    list,
    filters,
    review,
    change(cachedRow(list, review).reply),
  );
}
