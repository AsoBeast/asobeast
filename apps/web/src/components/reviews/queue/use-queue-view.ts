"use client";

import { useCallback, useMemo } from "react";
import { useQueryStates } from "nuqs";
import { reviewQueueParsers } from "@/lib/search-params";
import { queueView, type ReviewQueueView } from "./queue-view";

export type QueueViewChange = {
  [Filter in keyof ReviewQueueView]?: ReviewQueueView[Filter] | null;
};

export function useQueueView() {
  const [search, setSearch] = useQueryStates(reviewQueueParsers);
  const view = useMemo(() => queueView(search), [search]);
  const setView = useCallback(
    (change: QueueViewChange) => void setSearch({ ...change, reply: null }),
    [setSearch],
  );
  const setReply = useCallback(
    (reply: string | null) => void setSearch({ reply }),
    [setSearch],
  );

  return { view, reply: search.reply, setView, setReply };
}

export type SetQueueView = ReturnType<typeof useQueueView>["setView"];
