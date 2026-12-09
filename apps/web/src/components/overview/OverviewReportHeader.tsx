"use client";

import { useQueryStates } from "nuqs";
import { ReportHeader } from "@/components/app-detail/ReportHeader";
import { overviewRangeParsers } from "@/lib/search-params";
import {
  overviewTitle,
  useOverviewView,
  useTop10View,
} from "./use-overview-view";

export function OverviewReportHeader({ id }: { id: string }) {
  const [ranges] = useQueryStates(overviewRangeParsers);
  const { view } = useOverviewView(id);
  const { top10View } = useTop10View(id);

  return (
    <ReportHeader
      id={id}
      page="Overview"
      ranges={[
        { label: overviewTitle(view, top10View), preset: ranges.range },
        { label: "Category ranks", preset: ranges.categoryRange },
      ]}
    />
  );
}
