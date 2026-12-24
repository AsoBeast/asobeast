"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import type { ReviewReplyPostResult, Store } from "@asobeast/shared";
import type { ShownReply } from "@/lib/api";
import { useSharedFlight } from "@/lib/single-flight";
import { postedToast, WITHDRAWN_TOAST } from "./store-reply-access";

export function useStorePosting({
  store,
  post,
  withdraw,
}: {
  store: Store;
  post: (shown: ShownReply) => Promise<ReviewReplyPostResult>;
  withdraw: () => Promise<ReviewReplyPostResult>;
}) {
  const postAndTell = useCallback(
    async (shown: ShownReply) => {
      const { review } = await post(shown);
      if (review.reply?.post) {
        toast.success(postedToast(store, review.reply.post));
      }
    },
    [post, store],
  );
  const withdrawAndTell = useCallback(async () => {
    await withdraw();
    toast.success(WITHDRAWN_TOAST);
  }, [withdraw]);
  const publish = useSharedFlight(postAndTell);
  const withdrawOnce = useSharedFlight(withdrawAndTell);
  const retract = () => void withdrawOnce(undefined).catch(() => null);

  return { publish, retract };
}
