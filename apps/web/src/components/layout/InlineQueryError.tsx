"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRemovalFocusRecovery } from "@/lib/focus-handoff";
import { cn } from "@/lib/utils";

export interface RetryableRead {
  data: unknown;
  isError: boolean;
  isFetching: boolean;
  errorUpdatedAt: number;
  refetch: () => Promise<unknown>;
}

export const failedRead = (read: RetryableRead): boolean =>
  read.data === undefined &&
  (read.isError || (read.isFetching && read.errorUpdatedAt > 0));

export function InlineQueryError({
  message,
  read,
  fallbackId,
}: {
  message: string;
  read: RetryableRead;
  fallbackId?: string;
}) {
  const retrying = read.isFetching;
  const retry = useRemovalFocusRecovery<HTMLButtonElement>(fallbackId);
  return (
    <div className="flex flex-wrap items-center gap-3 text-body text-muted-foreground">
      <span role="alert">{message}</span>
      <Button
        ref={retry}
        size="sm"
        variant="outline"
        aria-disabled={retrying || undefined}
        onClick={() => {
          if (!retrying) void read.refetch();
        }}
      >
        <RefreshCw className={cn(retrying && "animate-spin")} />
        Retry
      </Button>
    </div>
  );
}
