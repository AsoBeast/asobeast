"use client";

import { useCallback, useSyncExternalStore } from "react";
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
  type ShownReply,
  withdrawReviewReply,
} from "@/lib/api";
import {
  invalidateReviewReplyMutation,
  invalidateReviewReplyPost,
  replaceReview,
  upsertReviewReply,
} from "@/lib/queries";
import {
  bulkMarksEnded,
  REVIEW_REPLY_SAVE,
  REVIEW_REPLY_STORE,
} from "@/lib/review-queue-reads";
import {
  pendingReplySave,
  type PendingReplySave,
  subscribeReplySaves,
  trackReplySave,
} from "@/lib/unsaved-replies";
import { replyChange } from "./store-reply-change";

interface InTurn {
  ready: Promise<unknown>;
}

interface SaveRequest {
  text: string;
  shown: string | Promise<string>;
}

const failWith = (fallback: string) => (error: Error) =>
  toast.error(error instanceof ApiError ? error.envelope.message : fallback);

const GATEWAY_TIMEOUT = 504;

const POST_UNANSWERED =
  "No answer arrived in time, so the reply may be posted already. Reload the page before you post again.";

const isUnanswered = (error: Error) =>
  error instanceof ApiError && error.envelope.statusCode === GATEWAY_TIMEOUT;

const removedBy = (body: ReviewReplyPatchRequest, reply: ReviewReplyItem) =>
  body.replied === false && !reply.text;

const shownAfter = (
  queued: PendingReplySave | null,
  shownText: string,
): SaveRequest["shown"] =>
  queued?.saved.then(
    (reply) => reply.text,
    () => shownText,
  ) ?? shownText;

export function useReviewReply(appId: string, review: ReviewItem) {
  const queryClient = useQueryClient();
  const saveQueued = useSyncExternalStore(
    subscribeReplySaves,
    () => pendingReplySave(review.id) !== null,
    () => false,
  );
  const lastSave = useCallback(
    () => pendingReplySave(review.id)?.saved.catch(() => null),
    [review.id],
  );
  const earlierWrites = useCallback(
    () => Promise.all([lastSave(), bulkMarksEnded(queryClient)]),
    [queryClient, lastSave],
  );
  const seed = (reply: ReviewReplyItem | null) =>
    upsertReviewReply(queryClient, appId, review, reply);
  const onSettled = () => invalidateReviewReplyMutation(queryClient, appId);

  const replace = ({ review: next }: Pick<ReviewReplyPostResult, "review">) =>
    replaceReview(queryClient, appId, next, review);
  const failSaving = (error: Error) => {
    const change = replyChange(error);
    if (change) replace(change);
    else failWith("Could not save the reply")(error);
  };

  const saving = useMutation({
    mutationKey: REVIEW_REPLY_SAVE,
    mutationFn: async ({ text, shown, ready }: SaveRequest & InTurn) => {
      await ready;
      return patchReviewReply(appId, review.id, {
        text,
        shownText: await shown,
      });
    },
    onSuccess: seed,
    onSettled,
    onError: failSaving,
  });
  const patching = useMutation({
    mutationKey: REVIEW_REPLY_SAVE,
    mutationFn: async ({
      body,
      ready,
    }: { body: ReviewReplyPatchRequest } & InTurn) => {
      await ready;
      return patchReviewReply(appId, review.id, body);
    },
    onSuccess: (reply, { body }) => seed(removedBy(body, reply) ? null : reply),
    onSettled,
    onError: failSaving,
  });
  const onStoreSettled = () => invalidateReviewReplyPost(queryClient, appId);
  const posting = useMutation({
    mutationKey: REVIEW_REPLY_STORE,
    mutationFn: async (shown: ShownReply) => {
      await lastSave();
      return postReviewReply(appId, review.id, shown);
    },
    onSuccess: replace,
    onSettled: onStoreSettled,
    onError: (error) => {
      const change = replyChange(error);
      if (change) replace(change);
      else if (isUnanswered(error)) toast.error(POST_UNANSWERED);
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
    mutationFn: async ({ ready }: InTurn) => {
      await ready;
      return deleteReviewReply(appId, review.id);
    },
    onSuccess: () => seed(null),
    onSettled,
    onError: failWith("Could not discard the reply"),
  });
  const save = useCallback(
    (text: string, shownText: string, atOnce = false) => {
      const queued = pendingReplySave(review.id);
      if (queued?.text === text) return queued.saved;
      const saved = saving.mutateAsync({
        text,
        ...(atOnce
          ? { shown: queued?.text ?? shownText, ready: Promise.resolve() }
          : { shown: shownAfter(queued, shownText), ready: earlierWrites() }),
      });
      trackReplySave(review.id, { text, saved });
      return saved;
    },
    [review.id, saving.mutateAsync, earlierWrites],
  );

  const mark = useCallback(
    (body: ReviewReplyPatchRequest) =>
      patching.mutateAsync({ body, ready: earlierWrites() }),
    [patching.mutateAsync, earlierWrites],
  );

  return {
    save,
    saveQueued,
    mark,
    discard: () => discarding.mutateAsync({ ready: earlierWrites() }),
    post: posting.mutateAsync,
    withdraw: withdrawing.mutateAsync,
    pending:
      patching.isPending ||
      discarding.isPending ||
      posting.isPending ||
      withdrawing.isPending,
  };
}
