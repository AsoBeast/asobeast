"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { ReviewItem } from "@asobeast/shared";
import { apiErrorMessage, markReviewsReplied } from "@/lib/api";
import { invalidateReviewBulkMark, markReviewReplies } from "@/lib/queries";
import {
  earlierMarksEnded,
  repliesSaved,
  REVIEW_REPLY_BULK,
} from "@/lib/review-queue-reads";
import { useSingleFlight } from "@/lib/single-flight";
import { bulkMarkReport } from "./bulk-mark-words";
import { replyIsOpen, reviewIdsOf } from "./review-rows";

const UNDO_TOAST_MS = 10_000;

export function useBulkMark(
  appId: string,
  onMarked: (reviewIds: string[]) => void,
) {
  const queryClient = useQueryClient();
  const send = async (reviews: readonly ReviewItem[], replied: boolean) => {
    await Promise.all([
      repliesSaved(queryClient),
      earlierMarksEnded(queryClient, reviews),
    ]);
    const { changed } = await markReviewsReplied(appId, {
      reviewIds: reviewIdsOf(reviews),
      replied,
    });
    const ids = new Set(changed);
    return markReviewReplies(
      queryClient,
      appId,
      reviews.filter(({ id }) => ids.has(id)),
      replied,
    );
  };
  const onSettled = () =>
    invalidateReviewBulkMark(queryClient, appId, { reload: !replyIsOpen() });

  const undoing = useMutation({
    mutationKey: REVIEW_REPLY_BULK,
    mutationFn: (reviews: readonly ReviewItem[]) => send(reviews, false),
    onSettled,
    onError: (error, reviews) => {
      toast.error(apiErrorMessage(error, "Could not undo the mark"), {
        duration: UNDO_TOAST_MS,
        action: { label: "Try again", onClick: () => undoing.mutate(reviews) },
      });
    },
  });
  const marking = useMutation({
    mutationKey: REVIEW_REPLY_BULK,
    mutationFn: (reviews: readonly ReviewItem[]) => send(reviews, true),
    onSuccess: (marked, reviews) => {
      const { level, message, description } = bulkMarkReport(
        marked.length,
        reviews.length,
      );
      toast[level](
        message,
        marked.length > 0
          ? {
              description,
              duration: UNDO_TOAST_MS,
              action: { label: "Undo", onClick: () => undoing.mutate(marked) },
            }
          : undefined,
      );
      onMarked(reviewIdsOf(reviews));
    },
    onSettled,
    onError: (error) => {
      toast.error(apiErrorMessage(error, "Could not mark the reviews"));
    },
  });

  return { mark: useSingleFlight(marking), marking: marking.isPending };
}
