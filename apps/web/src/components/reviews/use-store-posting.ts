"use client";

import { useState } from "react";
import { toast } from "sonner";
import type {
  ReviewReplyPostResult,
  Store,
  StoreReplyChangedDetail,
} from "@asobeast/shared";
import { apiErrorMessage } from "@/lib/api";
import { useSharedFlight } from "@/lib/single-flight";
import { useMounted } from "@/lib/use-mounted";
import { postedToast, WITHDRAWN_TOAST } from "./store-reply-access";
import { storeReplyChange } from "./store-reply-change";

export function useStorePosting({
  store,
  saveIfChanged,
  post,
  withdraw,
}: {
  store: Store;
  saveIfChanged: () => Promise<unknown>;
  post: () => Promise<ReviewReplyPostResult>;
  withdraw: () => Promise<ReviewReplyPostResult>;
}) {
  const postOnce = useSharedFlight(post);
  const withdrawOnce = useSharedFlight(withdraw);
  const mounted = useMounted();
  const [change, setChange] = useState<StoreReplyChangedDetail | null>(null);

  const keep = () => setChange(null);

  const showChange = (error: unknown) => {
    const found = storeReplyChange(error);
    if (!found) return;
    if (mounted.current) setChange(found);
    else toast.error(apiErrorMessage(error, "Could not post the reply"));
  };

  const publish = () => {
    keep();
    void saveIfChanged()
      .then(() => postOnce(undefined))
      .then(({ review }) => {
        if (review.reply?.post) {
          toast.success(postedToast(store, review.reply.post));
        }
      })
      .catch(showChange);
  };

  const retract = () =>
    void withdrawOnce(undefined)
      .then(() => toast.success(WITHDRAWN_TOAST))
      .catch(() => null);

  return { change, keep, publish, retract };
}
