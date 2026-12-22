"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { ReviewItem } from "@asobeast/shared";
import { apiErrorMessage, markReviewsReplied } from "@/lib/api";
import { invalidateReviewBulkMark, markReviewReplies } from "@/lib/queries";
import {
  bulkMarkInTurn,
  REVIEW_REPLY_BULK,
  type BulkMark,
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
  const inTurn = (reviews: readonly ReviewItem[]) =>
    bulkMarkInTurn(queryClient, reviews);
  const send = async ({ reviews, ready }: BulkMark, replied: boolean) => {
    await ready;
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
    mutationFn: (mark: BulkMark) => send(mark, false),
    onSettled,
    onError: (error, { reviews }) => {
      toast.error(apiErrorMessage(error, "Could not undo the mark"), {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Try again",
          onClick: () => undoing.mutate(inTurn(reviews)),
        },
      });
    },
  });
  const marking = useMutation({
    mutationKey: REVIEW_REPLY_BULK,
    mutationFn: (mark: BulkMark) => send(mark, true),
    onSuccess: (marked, { reviews }) => {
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
              action: {
                label: "Undo",
                onClick: () => undoing.mutate(inTurn(marked)),
              },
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

  const markOnce = useSingleFlight(marking);
  return {
    mark: (reviews: readonly ReviewItem[]) => markOnce(inTurn(reviews)),
    marking: marking.isPending,
  };
}
