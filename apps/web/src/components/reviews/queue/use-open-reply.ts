"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { ReviewQueueView } from "./queue-view";
import type { QueueFeed } from "./use-queue-feed";
import { useReplyFocus } from "./use-reply-focus";

export function useOpenReply({
  feed,
  view,
  reply,
  setReply,
  end,
  fallback,
}: {
  feed: QueueFeed;
  view: ReviewQueueView;
  reply: string | null;
  setReply: (id: string | null) => void;
  end: RefObject<HTMLElement | null>;
  fallback: () => HTMLElement | null;
}) {
  const { list, followClosed } = useReplyFocus({ feed, end, fallback });
  const listKey = JSON.stringify(view);
  const [endedList, setEndedList] = useState<string | null>(null);
  const visit = useRef(0);

  useEffect(() => {
    visit.current += 1;
  }, [reply]);

  const open = (id: string) => {
    followClosed(null);
    setEndedList(null);
    setReply(id);
  };

  const close = (id: string) => {
    followClosed(id);
    setReply(null);
  };

  const goOn = async (id: string) => {
    const started = visit.current;
    const next = await feed.findNext(id);
    if (visit.current !== started || next.failed) return;
    if (next.id !== null) return open(next.id);
    setEndedList(listKey);
    end.current?.focus();
    setReply(null);
  };

  return { list, ended: endedList === listKey, open, close, goOn };
}
