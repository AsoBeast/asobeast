"use client";

import Link from "next/link";
import { formatCheckedPosition } from "@asobeast/shared";
import { Button } from "@/components/ui/button";
import { CHART_NOTICE } from "./ChartStates";
import { CHART_HEIGHT } from "./theme";
import { formatCountry, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { lastCheckedIndex, NOT_CHECKED, type RankingChartData } from "./pivot";

function Frame({
  title,
  body,
  action,
  children,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn(CHART_NOTICE, "gap-2", CHART_HEIGHT.hero)}>
      <p className="max-w-prose text-body font-medium">{title}</p>
      <p className="max-w-prose text-body text-muted-foreground">{body}</p>
      {children}
      {action}
    </div>
  );
}

export function NoKeywordsTracked({ id }: { id: string }) {
  return (
    <Frame
      title="No keywords tracked yet"
      body="Ranking history is drawn from the keywords you track for this app."
      action={
        <Button asChild size="sm" className="print:hidden">
          <Link href={`/apps/${id}/keywords`}>Go to keywords</Link>
        </Button>
      }
    />
  );
}

export function NoKeywordsInMarket({
  id,
  country,
  action,
}: {
  id: string;
  country: string;
  action?: React.ReactNode;
}) {
  return (
    <Frame
      title={`No keywords tracked in ${formatCountry(country)} yet`}
      body="Track keywords for this market to follow their positions here."
      action={
        action === undefined ? (
          <Button asChild size="sm" className="print:hidden">
            <Link href={`/apps/${id}/keywords?country=${country}`}>
              Go to keywords
            </Link>
          </Button>
        ) : (
          action
        )
      }
    />
  );
}

const FIRST_CHECK =
  "The daily pipeline checks each tracked keyword and the first points appear within 24 hours of import.";

export function NoPositionsYet() {
  return <Frame title="No positions captured yet" body={FIRST_CHECK} />;
}

export function NoChecksYet() {
  return <Frame title="No checks yet" body={FIRST_CHECK} />;
}

export function NoCheckUntil({ day }: { day: string }) {
  return (
    <Frame
      title={`No check on or before ${formatDate(day)}`}
      body="Choose a later day to compare."
    />
  );
}

export function NoDataInRange({ onWiden }: { onWiden?: () => void }) {
  return (
    <Frame
      title="Nothing captured in this range"
      body="These keywords have history outside the selected window."
      action={
        onWiden ? (
          <Button
            size="sm"
            variant="outline"
            className="print:hidden"
            onClick={onWiden}
          >
            Widen to 90 days
          </Button>
        ) : null
      }
    />
  );
}

export function InsufficientHistory({ data }: { data: RankingChartData }) {
  const lastIndex = lastCheckedIndex(data);
  const row = data.rows[lastIndex];
  const depths = data.depths[lastIndex];
  const counts = data.resultCounts[lastIndex];

  return (
    <Frame
      title="Not enough history for a trend"
      body="A line needs at least four daily checks. These are the latest captured positions."
    >
      <dl className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
        {data.keywordIds.map((keywordId) => {
          const value = row?.[keywordId];
          return (
            <div key={keywordId} className="flex flex-col items-center">
              <dt className="max-w-40 truncate text-caption text-muted-foreground">
                {data.seriesLabels[keywordId] ?? keywordId}
              </dt>
              <dd className="numeric text-title">
                {formatCheckedPosition(
                  typeof value === "number" ? value : null,
                  depths?.[keywordId] ?? null,
                  counts?.[keywordId] ?? null,
                ) ?? NOT_CHECKED}
              </dd>
            </div>
          );
        })}
      </dl>
    </Frame>
  );
}
