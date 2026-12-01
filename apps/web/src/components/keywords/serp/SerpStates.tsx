import type { ReactNode } from "react";
import { NO_APPS_SENTENCE, type Store } from "@asobeast/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { SERP_ROW_GRID } from "./SerpRow";
import { SerpSummarySkeleton } from "./SerpSummary";

function Panel({ children }: { children: ReactNode }) {
  return (
    <p className="mx-4 mt-4 p-6 text-center text-body text-muted-foreground">
      {children}
    </p>
  );
}

export function SerpNeverChecked() {
  return (
    <Panel>
      Not checked yet. The search results appear after the next daily check.
    </Panel>
  );
}

export function SerpNothingCaptured({ date }: { date: string }) {
  return (
    <Panel>
      {`Nothing was captured on ${formatDate(date)}. Pick a captured day.`}
    </Panel>
  );
}

export function SerpNoApps({ date }: { date?: string }) {
  return (
    <Panel>
      {date === undefined
        ? `${NO_APPS_SENTENCE}.`
        : `${NO_APPS_SENTENCE} on ${formatDate(date)}.`}
    </Panel>
  );
}

export function SerpNewerNoApps({
  checkedOn,
  shownOn,
}: {
  checkedOn: string;
  shownOn: string;
}) {
  return (
    <p className="px-4 pt-3 text-caption text-muted-foreground">
      <span>
        {`${NO_APPS_SENTENCE} on ${formatDate(checkedOn)}. The results below are from ${formatDate(shownOn)}.`}
      </span>
    </p>
  );
}

export function SerpKeptShort() {
  return (
    <p className="px-4 pt-3 text-caption text-muted-foreground">
      Positions below the top 10 are not kept for this day.
    </p>
  );
}

export function SerpSkeleton({ store }: { store: Store }) {
  return (
    <div aria-hidden className="flex flex-col">
      <SerpSummarySkeleton store={store} />
      <div className="px-4 pt-4 pb-1 text-label">
        <Skeleton className="h-lh w-12" />
      </div>
      {Array.from({ length: 10 }, (_, index) => (
        <div key={index} data-slot="serp-row" className={SERP_ROW_GRID}>
          <Skeleton className="col-start-1 row-start-1 ml-auto h-5 w-5" />
          <Skeleton className="col-start-2 row-start-1 size-10 rounded-lg" />
          <div className="col-start-3 row-start-1 flex flex-col gap-0.5">
            <Skeleton className="h-lh w-3/4" />
            <Skeleton className="h-lh w-1/2 text-caption" />
            <Skeleton className="h-lh w-1/3 text-caption" />
          </div>
          <Skeleton className="col-start-4 row-start-1 h-4 w-12" />
        </div>
      ))}
    </div>
  );
}
