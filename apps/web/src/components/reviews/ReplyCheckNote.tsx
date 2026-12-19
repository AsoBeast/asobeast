"use client";

import { useState } from "react";
import type { ReviewItem, Store } from "@asobeast/shared";
import { LocalTime } from "@/components/layout/LocalTime";
import { mayMissNewerReply } from "./store-reply-change";

export function ReplyCheckNote({
  store,
  review: { reviewedAt, replyCheckedAt },
}: {
  store: Store;
  review: ReviewItem;
}) {
  const [openedAt] = useState(() => Date.now());
  if (!mayMissNewerReply(store, reviewedAt, openedAt)) return null;
  return (
    <p className="w-full text-start text-caption text-muted-foreground">
      <span>
        Google lets AsoBeast check reviews written or changed in the last week,
        so a newer reply to this one may go unnoticed.
      </span>
      {replyCheckedAt ? (
        <>
          <span> Its reply was last read on </span>
          <LocalTime value={replyCheckedAt} />
          <span>.</span>
        </>
      ) : null}
    </p>
  );
}
