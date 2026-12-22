import type { ReviewItem, ReviewReplyState } from "@asobeast/shared";
import { survivingNeighbour } from "@/lib/focus-handoff";
import { SELECT_ALL_REVIEWS_ID } from "./SelectAllReviews";

export const reviewIdsOf = (reviews: readonly ReviewItem[]): string[] =>
  reviews.map(({ id }) => id);

const leavesWhenMarked = (replyState: ReviewReplyState | null) =>
  replyState === "needs_reply" || replyState === "drafted";

export const replyIsOpen = (): boolean =>
  document.querySelector("article[data-open]") !== null;

function focusTarget(
  reviewIds: readonly string[],
  rowsLeave: boolean,
): HTMLElement | null {
  const chosen = new Set(reviewIds);
  const boxes = [
    ...document.querySelectorAll<HTMLElement>("[data-select-review]"),
  ];
  const isChosen = (box: HTMLElement) =>
    chosen.has(box.dataset.selectReview ?? "");
  const box = rowsLeave
    ? survivingNeighbour(boxes, isChosen)
    : boxes.find(isChosen);
  return box ?? document.getElementById(SELECT_ALL_REVIEWS_ID);
}

export const focusAfterClear = (reviewIds: readonly string[]) =>
  focusTarget(reviewIds, false);

export const focusAfterMark = (
  reviewIds: readonly string[],
  replyState: ReviewReplyState | null,
) => focusTarget(reviewIds, leavesWhenMarked(replyState));
