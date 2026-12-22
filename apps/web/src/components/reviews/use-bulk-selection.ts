"use client";

import { useRef } from "react";
import type { ReviewItem, ReviewReplyState } from "@asobeast/shared";
import { useFocusAfterCommit } from "@/lib/focus-handoff";
import { focusAfterClear, focusAfterMark, reviewIdsOf } from "./review-rows";
import { useBulkMark } from "./use-bulk-mark";
import type { ReviewSelection } from "./use-review-selection";

export function useBulkSelection({
  appId,
  replyState,
  shown,
  selection,
}: {
  appId: string;
  replyState: ReviewReplyState | null;
  shown: readonly ReviewItem[];
  selection: ReviewSelection;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const handOffFocus = useFocusAfterCommit();
  const selected = shown.filter(({ id }) => selection.has(id));

  const leaveBar = (target: HTMLElement | null) => {
    const active = document.activeElement;
    if (bar.current?.contains(active)) handOffFocus(target, active);
  };
  const { mark, marking } = useBulkMark(appId, (reviewIds) => {
    leaveBar(focusAfterMark(reviewIds, replyState));
    selection.setMany(reviewIds, false);
  });

  return {
    bar,
    selected,
    marking,
    mark: () => mark(selected),
    selectAll: (chosen: boolean) =>
      selection.setMany(reviewIdsOf(shown), chosen),
    clear: () => {
      const reviewIds = reviewIdsOf(selected);
      leaveBar(focusAfterClear(reviewIds));
      selection.setMany(reviewIds, false);
    },
  };
}
