"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  NoChecksYet,
  NoCheckUntil,
  NoKeywordsInMarket,
  NoKeywordsTracked,
} from "@/components/charts/RankingStates";
import { ExportCsvButton } from "@/components/ExportCsvButton";
import { CardContent, CardFooter } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { keywordsOptions, rankingsCompareOptions } from "@/lib/queries";
import { exportComparison } from "./comparison-csv";
import { CompareLists } from "./CompareLists";
import { CompareSummary } from "./CompareSummary";
import { CompareTimeline } from "./CompareTimeline";
import type { CompareDays } from "./ordered-days";

function EmptyComparison({
  id,
  country,
  trackedHere,
  trackedAny,
  uncheckedUntil,
}: {
  id: string;
  country: string | undefined;
  trackedHere: boolean;
  trackedAny: boolean;
  uncheckedUntil: string | null;
}) {
  if (!trackedAny) return <NoKeywordsTracked id={id} />;
  if (!trackedHere && country) {
    return <NoKeywordsInMarket id={id} country={country} />;
  }
  return uncheckedUntil ? (
    <NoCheckUntil day={uncheckedUntil} />
  ) : (
    <NoChecksYet />
  );
}

export function CompareBody({
  id,
  days,
  country,
}: {
  id: string;
  days: CompareDays;
  country: string | undefined;
}) {
  const { data: tracked } = useSuspenseQuery(keywordsOptions(id));
  const { data } = useSuspenseQuery(rankingsCompareOptions(id, days, country));
  const lastCheck = data.checkDays[0] ?? null;
  if (data.to.day === null) {
    return (
      <CardContent>
        <EmptyComparison
          id={id}
          country={country}
          trackedHere={tracked.some(
            (item) => !country || item.country === country,
          )}
          trackedAny={tracked.length > 0}
          uncheckedUntil={lastCheck && data.to.requested}
        />
      </CardContent>
    );
  }
  return (
    <>
      <CardContent className="@container/compare flex flex-col gap-6">
        <CompareSummary comparison={data} />
        <div className="grid grid-cols-1 gap-6 border-t border-border-subtle pt-4 @5xl/compare:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <CompareLists
            id={id}
            country={country}
            comparison={data}
            fromDay={data.from.day ?? data.from.requested}
            toDay={data.to.day}
          />
          <div className="min-w-0 border-border-subtle @5xl/compare:border-l @5xl/compare:pl-6">
            <CompareTimeline
              changes={data.changes}
              annotations={data.annotations}
            />
          </div>
        </div>
      </CardContent>
      <CardFooter className="flex-wrap justify-between gap-y-2">
        <span>{lastCheck && `Last check ${formatDate(lastCheck)}`}</span>
        <ExportCsvButton
          subject="the rankings comparison"
          className="print:hidden"
          onClick={() => exportComparison(id, data)}
        />
      </CardFooter>
    </>
  );
}
