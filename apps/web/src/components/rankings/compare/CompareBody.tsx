"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { NoChecksYet } from "@/components/charts/RankingStates";
import { CardContent } from "@/components/ui/card";
import { rankingsCompareOptions } from "@/lib/queries";
import { CompareSummary } from "./CompareSummary";
import type { CompareDays } from "./use-compare-days";

export function CompareBody({
  id,
  days,
  country,
}: {
  id: string;
  days: CompareDays;
  country: string | undefined;
}) {
  const { data } = useSuspenseQuery(rankingsCompareOptions(id, days, country));
  if (data.to.day === null) {
    return (
      <CardContent>
        <NoChecksYet />
      </CardContent>
    );
  }
  return (
    <CardContent className="flex flex-col gap-4">
      <CompareSummary comparison={data} />
    </CardContent>
  );
}
