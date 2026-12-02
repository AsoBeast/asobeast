"use client";

import { useId } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CapturedDayPicker } from "@/components/day-picker/CapturedDayPicker";
import { Skeleton } from "@/components/ui/skeleton";
import { rankingsCompareOptions } from "@/lib/queries";
import { pickFrom, pickTo, type DayPair } from "./ordered-days";
import { useCompareDays } from "./use-compare-days";

function DayGroup({
  label,
  dates,
  value,
  onSelect,
}: {
  label: string;
  dates: readonly string[] | undefined;
  value: string | null;
  onSelect: (day: string) => void;
}) {
  const labelId = useId();
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex items-center gap-2"
    >
      <span id={labelId} className="min-w-9 text-label text-muted-foreground">
        {label}
      </span>
      {dates ? (
        <CapturedDayPicker dates={dates} value={value} onSelect={onSelect} />
      ) : (
        <Skeleton aria-hidden className="h-9 w-56" />
      )}
    </div>
  );
}

export function CompareControls({
  id,
  country,
}: {
  id: string;
  country: string | undefined;
}) {
  const { days, setDays } = useCompareDays();
  const { data } = useQuery({
    ...rankingsCompareOptions(id, days, country),
    placeholderData: keepPreviousData,
  });
  const shown: DayPair = {
    from: data?.from.day ?? null,
    to: data?.to.day ?? null,
  };
  const write = ({ from, to }: DayPair) => setDays(from, to);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <DayGroup
        label="From"
        dates={data?.checkDays}
        value={shown.from}
        onSelect={(day) => write(pickFrom(day, shown))}
      />
      <DayGroup
        label="To"
        dates={data?.checkDays}
        value={shown.to}
        onSelect={(day) => write(pickTo(day, shown))}
      />
    </div>
  );
}
