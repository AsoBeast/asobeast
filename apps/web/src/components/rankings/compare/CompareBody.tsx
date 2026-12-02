"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  NoChecksYet,
  NoKeywordsInMarket,
  NoKeywordsTracked,
} from "@/components/charts/RankingStates";
import { ExportCsvButton } from "@/components/ExportCsvButton";
import { CardContent, CardFooter } from "@/components/ui/card";
import { keywordsOptions, rankingsCompareOptions } from "@/lib/queries";
import { exportComparison } from "./comparison-csv";
import { compareFacts } from "./compare-footer";
import { CompareLists } from "./CompareLists";
import { CompareSummary } from "./CompareSummary";
import { CompareTimeline } from "./CompareTimeline";
import type { CompareDays } from "./use-compare-days";

function EmptyComparison({
  id,
  country,
  trackedHere,
  trackedAny,
}: {
  id: string;
  country: string | undefined;
  trackedHere: boolean;
  trackedAny: boolean;
}) {
  if (!trackedAny) return <NoKeywordsTracked id={id} />;
  if (!trackedHere && country) {
    return <NoKeywordsInMarket id={id} country={country} />;
  }
  return <NoChecksYet />;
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
        <span>{compareFacts(data)}</span>
        <ExportCsvButton
          subject="the rankings comparison"
          className="print:hidden"
          onClick={() => exportComparison(id, data)}
        />
      </CardFooter>
    </>
  );
}
