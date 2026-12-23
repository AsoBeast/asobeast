"use client";

import type { RefObject } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";

export function ReviewsBulkBar({
  ref,
  count,
  busy,
  onMark,
  onClear,
}: {
  ref: RefObject<HTMLDivElement | null>;
  count: number;
  busy: boolean;
  onMark: () => void;
  onClear: () => void;
}) {
  return (
    <div className="sticky bottom-4 z-20 flex justify-center p-2">
      <div
        ref={ref}
        data-slot="bulk-bar"
        role="group"
        aria-label="Bulk review actions"
        className="flex flex-wrap items-center gap-2 rounded-lg border bg-popover px-3 py-2 text-body shadow-overlay"
      >
        <span className="numeric font-medium">
          {`${formatNumber(count)} selected`}
        </span>
        <Button
          size="sm"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onMark();
          }}
        >
          <Check aria-hidden />
          Mark as replied
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Clear selection"
          onClick={onClear}
        >
          <X aria-hidden className="max-sm:hidden" />
          Clear
        </Button>
      </div>
    </div>
  );
}
