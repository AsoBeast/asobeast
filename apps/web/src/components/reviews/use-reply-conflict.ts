"use client";

import { useState } from "react";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/api";
import { useMounted } from "@/lib/use-mounted";
import {
  isKeptChange,
  replyChange,
  type ReplyChange,
} from "./store-reply-change";
import type { ReplyText } from "./use-reply-text";

interface Attempt {
  doing: "post" | "save" | "mark";
  mine: string;
  storeReply: string | null;
}

export interface ReplyConflict extends Attempt {
  change: ReplyChange;
}

export function useReplyConflict(
  reviewId: string,
  { holdText, showSaved, startFrom }: ReplyText,
) {
  const mounted = useMounted();
  const [conflict, setConflict] = useState<ReplyConflict | null>(null);

  const raise = (error: unknown, attempt: Attempt) => {
    const change = replyChange(error);
    if (!change) return;
    if (mounted.current) {
      holdText(attempt.mine);
      setConflict({ ...attempt, change });
      return;
    }
    toast.error(apiErrorMessage(error, "The reply changed meanwhile"), {
      id: `reply-${reviewId}`,
    });
  };

  const keep = () => {
    if (!conflict || !isKeptChange(conflict.change)) return;
    if (conflict.doing === "post" && conflict.change.text === null) {
      startFrom("");
    } else showSaved();
  };

  return { conflict, raise, close: () => setConflict(null), keep };
}
