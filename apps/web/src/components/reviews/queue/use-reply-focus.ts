"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { focusCanMoveTo } from "@/lib/focus-handoff";
import type { QueueFeed } from "./use-queue-feed";
import { nextShown } from "./queue-view";

const replyButton = (
  list: HTMLElement | null,
  id: string | undefined,
): HTMLElement | null =>
  id === undefined
    ? null
    : (list?.querySelector<HTMLElement>(
        `[data-reply-to="${CSS.escape(id)}"]`,
      ) ?? null);

export function useReplyFocus({
  feed: { rows, shown, open, loadingOn },
  end,
  fallback,
}: {
  feed: QueueFeed;
  end: RefObject<HTMLElement | null>;
  fallback: () => HTMLElement | null;
}): {
  list: RefObject<HTMLDivElement | null>;
  followClosed: (id: string | null) => void;
} {
  const list = useRef<HTMLDivElement>(null);
  const followed = useRef<{ id: string; landed: boolean } | null>(null);

  useEffect(() => {
    const closed = followed.current;
    if (closed === null || closed.id === open) return;
    const own = replyButton(list.current, closed.id);
    const held = document.activeElement;
    if (own && closed.landed) {
      if (held !== own) followed.current = null;
      return;
    }
    const next =
      own ?? replyButton(list.current, nextShown(rows, shown, closed.id));
    const target = next ?? end.current ?? fallback();
    if (held === end.current || focusCanMoveTo(target)) target?.focus();
    const waiting = next === null && loadingOn;
    followed.current =
      own || waiting ? { ...closed, landed: own !== null } : null;
  });

  const followClosed = useCallback((id: string | null) => {
    followed.current = id === null ? null : { id, landed: false };
  }, []);

  return { list, followClosed };
}
