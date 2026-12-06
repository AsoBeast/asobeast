"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { RangeParams } from "@/lib/api";
import { dailyRunsOptions } from "@/lib/queries";
import { missedDays } from "./daily-runs";

export function useMissedDays(range: RangeParams): ReadonlySet<string> {
  const { data } = useQuery(dailyRunsOptions(range));
  return useMemo(() => missedDays(data), [data]);
}
