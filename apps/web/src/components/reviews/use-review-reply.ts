"use client";

import { useCallback, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type {
  ReviewItem,
  ReviewReplyItem,
  ReviewReplyPatchRequest,
  ReviewReplyPostResult,
} from "@asobeast/shared";
import {
  ApiError,
  deleteReviewReply,
  patchReviewReply,
  postReviewReply,
  withdrawReviewReply,
} from "@/lib/api";
import {
  invalidateReviewReplyMutation,
  invalidateReviewReplyPost,
  replaceReview,
  upsertReviewReply,
} from "@/lib/queries";
import {
  REVIEW_REPLY_SAVE,
  REVIEW_REPLY_STORE,
} from "@/lib/review-queue-reads";
import { storeReplyChange } from "./store-reply-change";

interface QueuedSave {
  text: string;
  pending: Promise<ReviewReplyItem>;
}

const failWith = (fallback: string) => (error: Error) =>
  toast.error(error instanceof ApiError ? error.envelope.message : fallback);

const removedBy = (body: ReviewReplyPatchRequest, reply: ReviewReplyItem) =>
  body.replied === false && !reply.text;

export function useReviewReply(appId: string, review: ReviewItem) {
  const queryClient = useQueryClient();
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());
  const lastQueued = useRef<QueuedSave | null>(null);
  const [saveQueued, setSaveQueued] = useState(false);
  const seed = (reply: ReviewReplyItem | null) =>
    upsertReviewReply(queryClient, appId, review, reply);
  const onSettled = () => invalidateReviewReplyMutation(queryClient, appId);

  const saving = useMutation({
    mutationKey: REVIEW_REPLY_SAVE,
    mutationFn: (text: string) => patchReviewReply(appId, review.id, { text }),
    onSuccess: seed,
    onSettled,
    onError: failWith("Could not save the reply"),
  });
  const patching = useMutation({
    mutationKey: REVIEW_REPLY_SAVE,
    mutationFn: async (body: ReviewReplyPatchRequest) => {
      await lastSave.current;
      return patchReviewReply(appId, review.id, body);
    },
    onSuccess: (reply, body) => seed(removedBy(body, reply) ? null : reply),
    onSettled,
    onError: failWith("Could not save the reply"),
  });
  const replace = ({ review: next }: Pick<ReviewReplyPostResult, "review">) =>
    replaceReview(queryClient, appId, next, review);
  const onStoreSettled = () => invalidateReviewReplyPost(queryClient, appId);
  const posting = useMutation({
    mutationKey: REVIEW_REPLY_STORE,
    mutationFn: async () => {
      await lastSave.current;
      return postReviewReply(appId, review.id);
    },
    onSuccess: replace,
    onSettled: onStoreSettled,
    onError: (error) => {
      const change = storeReplyChange(error);
      if (change) replace(change);
      else failWith("Could not post the reply")(error);
    },
  });
  const withdrawing = useMutation({
    mutationKey: REVIEW_REPLY_STORE,
    mutationFn: () => withdrawReviewReply(appId, review.id),
    onSuccess: replace,
    onSettled: onStoreSettled,
    onError: failWith("Could not withdraw the reply"),
  });
  const discarding = useMutation({
    mutationKey: REVIEW_REPLY_SAVE,
    mutationFn: async () => {
      await lastSave.current;
      return deleteReviewReply(appId, review.id);
    },
    onSuccess: () => seed(null),
    onSettled,
    onError: failWith("Could not discard the reply"),
  });
  const save = useCallback(
    (text: string) => {
      const queued = lastQueued.current;
      if (queued?.text === text) return queued.pending;
      const pending = lastSave.current.then(() => saving.mutateAsync(text));
      const entry = { text, pending };
      lastQueued.current = entry;
      setSaveQueued(true);
      lastSave.current = pending.catch(() => null);
      void lastSave.current.then(() => {
        if (lastQueued.current !== entry) return;
        lastQueued.current = null;
        setSaveQueued(false);
      });
      return pending;
    },
    [saving.mutateAsync],
  );

  return {
    save,
    saveQueued,
    mark: patching.mutateAsync,
    discard: discarding.mutateAsync,
    post: posting.mutateAsync,
    withdraw: withdrawing.mutateAsync,
    pending:
      patching.isPending ||
      discarding.isPending ||
      posting.isPending ||
      withdrawing.isPending,
  };
}
