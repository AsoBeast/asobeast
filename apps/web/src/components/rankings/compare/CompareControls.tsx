"use client";

import { useId } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { CapturedDayPicker } from "@/components/day-picker/CapturedDayPicker";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { changesOptions, rankingsCompareOptions } from "@/lib/queries";
import { beforeLastUpdate } from "./before-last-update";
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

const PRESET_WINDOW_DAYS = 365;

function presetHint(pending: boolean, country: string | undefined): string {
  if (pending) return "Reading your listing changes";
  const listing = country ? "your listing" : "your home listing";
  return `No change to ${listing} in the last ${PRESET_WINDOW_DAYS} days`;
}

function BeforeLastUpdate({
  id,
  country,
  onPick,
}: {
  id: string;
  country: string | undefined;
  onPick: (from: string) => void;
}) {
  const hintId = useId();
  const { data, isPending } = useQuery(
    changesOptions(id, PRESET_WINDOW_DAYS, country),
  );
  const from = data ? beforeLastUpdate(data.events) : null;
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-disabled={from === null || undefined}
        aria-describedby={from === null ? hintId : undefined}
        onClick={() => {
          if (from) onPick(from);
        }}
      >
        <History aria-hidden />
        Before my last update
      </Button>
      {from === null ? (
        <span id={hintId} className="sr-only">
          {presetHint(isPending, country)}
        </span>
      ) : null}
    </>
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
      <BeforeLastUpdate
        id={id}
        country={country}
        onPick={(from) => setDays(from, null, "push")}
      />
    </div>
  );
}
