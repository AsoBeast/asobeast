"use client";

import type { Ref } from "react";
import type { ReviewReplyCounts } from "@asobeast/shared";
import { Tabs, TabsList, TabsOption } from "@/components/ui/tabs";
import { formatNumber } from "@/lib/format";
import { literalOf } from "@/lib/literal";
import { REVIEW_QUEUES, type ReviewQueueName } from "@/lib/search-params";
import { queueCounts } from "./queue-view";

const QUEUE_LABELS: Record<ReviewQueueName, string> = {
  waiting: "To answer",
  drafts: "Drafts",
  replied: "Replied",
  all: "All",
};

export function ReviewQueueTabs({
  ref,
  queue,
  counts,
  onSelect,
}: {
  ref: Ref<HTMLDivElement>;
  queue: ReviewQueueName;
  counts: ReviewReplyCounts;
  onSelect: (queue: ReviewQueueName) => void;
}) {
  const totals = queueCounts(counts);

  return (
    <Tabs
      ref={ref}
      activationMode="manual"
      className="max-sm:w-full"
      value={queue}
      onValueChange={(next) => {
        const chosen = literalOf(REVIEW_QUEUES, next);
        if (chosen) onSelect(chosen);
      }}
    >
      <TabsList
        aria-label="Reply status"
        className="max-sm:w-full max-[22.5rem]:h-auto max-[22.5rem]:flex-wrap"
      >
        {REVIEW_QUEUES.map((name) => (
          <TabsOption
            key={name}
            value={name}
            data-queue={name}
            className="max-sm:flex-1 max-sm:px-1.5 max-[22.5rem]:h-7"
          >
            <span>{QUEUE_LABELS[name]}</span>
            <span className="numeric text-muted-foreground">
              {formatNumber(totals[name])}
            </span>
          </TabsOption>
        ))}
      </TabsList>
    </Tabs>
  );
}
