"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import type { RankingsComparisonSide } from "@asobeast/shared";
import { NoChecksYet } from "@/components/charts/RankingStates";
import { CardContent } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { rankingsCompareOptions } from "@/lib/queries";
import type { CompareDays } from "./use-compare-days";

function substitution(side: RankingsComparisonSide): string | null {
  if (side.day === side.requested) return null;
  const asked = formatDate(side.requested);
  return side.day === null
    ? `${asked} is before the first check`
    : `${asked} had no check, so ${formatDate(side.day)} is shown`;
}

function DayLine({
  from,
  to,
}: {
  from: RankingsComparisonSide;
  to: RankingsComparisonSide;
}) {
  const notes = [substitution(from), substitution(to)].filter(
    (note): note is string => note !== null,
  );
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body font-medium">
        {from.day === null
          ? `Comparing with ${formatDate(to.day)}`
          : `Comparing ${formatDate(from.day)} with ${formatDate(to.day)}`}
      </p>
      {notes.map((note) => (
        <p key={note} className="text-label text-faint-foreground">
          {note}
        </p>
      ))}
    </div>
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
      <DayLine from={data.from} to={data.to} />
    </CardContent>
  );
}
