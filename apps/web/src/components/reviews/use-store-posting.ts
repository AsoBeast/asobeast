"use client";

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
  const postOnce = useSharedFlight(post);
  const withdrawOnce = useSharedFlight(withdraw);

  const publish = async (shown: ShownReply) => {
    const { review } = await postOnce(shown);
    if (review.reply?.post) {
      toast.success(postedToast(store, review.reply.post));
    }
  };

  const retract = () =>
    void withdrawOnce(undefined)
      .then(() => toast.success(WITHDRAWN_TOAST))
      .catch(() => null);

  return { publish, retract };
}
