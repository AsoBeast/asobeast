"use client";

import { useState } from "react";
import { toast } from "sonner";
import type {
  ReviewItem,
  ReviewReplyPostResult,
  Store,
} from "@asobeast/shared";
import { apiErrorMessage, type ShownReply } from "@/lib/api";
import { useSharedFlight } from "@/lib/single-flight";
import { useMounted } from "@/lib/use-mounted";
import { postedToast, WITHDRAWN_TOAST } from "./store-reply-access";
import {
  isKeptChange,
  replyChange,
  type ReplyChange,
} from "./store-reply-change";

export function useStorePosting({
  store,
  review,
  text,
  holdText,
  showSaved,
  saveIfChanged,
  post,
  withdraw,
}: {
  store: Store;
  review: ReviewItem;
  text: string;
  holdText: (text: string) => void;
  showSaved: () => void;
  saveIfChanged: () => Promise<unknown>;
  post: (shown: ShownReply) => Promise<ReviewReplyPostResult>;
  withdraw: () => Promise<ReviewReplyPostResult>;
}) {
  const postOnce = useSharedFlight(post);
  const withdrawOnce = useSharedFlight(withdraw);
  const mounted = useMounted();
  const [change, setChange] = useState<ReplyChange | null>(null);

  const close = () => setChange(null);

  const keep = () => {
    if (change && isKeptChange(change) && change.text !== null) showSaved();
  };

  const showChange = (error: unknown, mine: string) => {
    const found = replyChange(error);
    if (!found) return;
    if (mounted.current) {
      if (isKeptChange(found)) holdText(mine);
      setChange(found);
    } else toast.error(apiErrorMessage(error, "Could not post the reply"));
  };

  const publish = () => {
    const shown = { text, storeReply: review.replyText ?? null };
    close();
    void saveIfChanged()
      .then(() => postOnce(shown))
      .then(({ review }) => {
        if (review.reply?.post) {
          toast.success(postedToast(store, review.reply.post));
        }
      })
      .catch((error: unknown) => showChange(error, shown.text));
  };

  const retract = () =>
    void withdrawOnce(undefined)
      .then(() => toast.success(WITHDRAWN_TOAST))
      .catch(() => null);

  return { change, close, keep, publish, retract };
}
