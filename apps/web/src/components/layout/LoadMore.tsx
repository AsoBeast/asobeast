"use client";

import { useRef, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { useFocusAfterCommit } from "@/lib/focus-handoff";

export interface LoadMoreFeed {
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => Promise<unknown>;
}

export function useLoadMore({ hasMore, loading, onLoadMore }: LoadMoreFeed): {
  end: RefObject<HTMLDivElement | null>;
  button: ReactNode;
} {
  const end = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const handOffFocus = useFocusAfterCommit();

  const loadMore = () => {
    if (loading) return;
    handOffFocus(end.current, button.current);
    void onLoadMore();
  };

  return {
    end,
    button: hasMore ? (
      <Button
        ref={button}
        variant="outline"
        size="sm"
        aria-disabled={loading || undefined}
        onClick={loadMore}
      >
        Load more
      </Button>
    ) : null,
  };
}

export function FeedEnd({
  end,
  error,
  children,
}: {
  end: RefObject<HTMLDivElement | null>;
  error: string | null;
  children: ReactNode;
}) {
  return (
    <div
      ref={end}
      data-slot="feed-end"
      tabIndex={-1}
      className="flex min-w-0 flex-col gap-1 rounded-sm outline-none"
    >
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
      {children}
    </div>
  );
}
