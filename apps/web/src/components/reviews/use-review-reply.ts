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
import { replyChange } from "./store-reply-change";

interface InTurn {
  ready: Promise<unknown>;
}

interface SaveRequest {
  text: string;
  shown: string | Promise<string>;
}

interface QueuedSave {
  text: string;
  pending: Promise<ReviewReplyItem>;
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

export function useReviewReply(appId: string, review: ReviewItem) {
  const queryClient = useQueryClient();
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());
  const lastQueued = useRef<QueuedSave | null>(null);
  const [saveQueued, setSaveQueued] = useState(false);
  const earlierWrites = useCallback(
    () => Promise.all([lastSave.current, bulkMarksEnded(queryClient)]),
    [queryClient],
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
      await lastSave.current;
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
    (text: string, shownText: string) => {
      const queued = lastQueued.current;
      if (queued?.text === text) return queued.pending;
      const shown = queued
        ? queued.pending.then(
            (reply) => reply.text,
            () => shownText,
          )
        : shownText;
      const pending = saving.mutateAsync({
        text,
        shown,
        ready: earlierWrites(),
      });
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
    [saving.mutateAsync, earlierWrites],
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
