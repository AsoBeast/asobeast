"use client";

import {
  useQuery,
  useSuspenseQuery,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useQueryState } from "nuqs";
import type { ChangeTimeline } from "@asobeast/shared";
import { failedRead } from "@/components/layout/InlineQueryError";
import { appDetailOptions, chartChangesOptions } from "@/lib/queries";
import { competitorReleasesParser } from "@/lib/search-params";
import {
  competitorReleaseMarks,
  RELEASE_FIELDS,
  type ChartMark,
} from "./change-marks";

export interface CompetitorReleases {
  marks: ChartMark[];
  failed: boolean;
  read: UseQueryResult<ChangeTimeline>;
}

export function useCompetitorReleases(
  id: string,
  days: number,
  market?: string,
): CompetitorReleases {
  const [asked] = useQueryState("competitorReleases", competitorReleasesParser);
  const { data: app } = useSuspenseQuery(appDetailOptions(id));
  const shown = asked && app.competitors.length > 0;
  const read = useQuery({
    ...chartChangesOptions(id, days, market, {
      owner: "competitors",
      fields: RELEASE_FIELDS[app.store],
    }),
    enabled: shown,
  });
  return {
    marks: shown
      ? competitorReleaseMarks(read.data?.events ?? [], app.store)
      : [],
    failed: shown && failedRead(read),
    read,
  };
}
