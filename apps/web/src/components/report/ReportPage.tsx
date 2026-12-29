"use client";

import { useCallback, useMemo, useState, type ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AppDetail } from "@asobeast/shared";
import { PrintReportButton } from "@/components/app-detail/PrintReportButton";
import { formatDay } from "@/lib/format";
import { useCachedQueryData } from "@/lib/use-cached-query-data";
import { UTC_DAYS_NOTE } from "@/lib/utc-day";
import { progressPollInterval } from "./report-progress";
import { reportReads, type ReportReads } from "./report-reads";
import { ReportCompetitors } from "./ReportCompetitors";
import { ReportKeywords } from "./ReportKeywords";
import { ReportListing } from "./ReportListing";
import { ReportNextSteps } from "./ReportNextSteps";
import { ReportOpportunities } from "./ReportOpportunities";
import { ReportReading } from "./ReportReading";
import { ReportReviews } from "./ReportReviews";
import { ReportSection } from "./ReportSection";
import { ReportSummary } from "./ReportSummary";

interface Section {
  title: string;
  failure: string;
  Content: ComponentType<{ country: string; reads: ReportReads }>;
}

const SECTIONS: Section[] = [
  {
    title: "Summary",
    failure: "The summary could not be loaded",
    Content: ReportSummary,
  },
  {
    title: "Keywords",
    failure: "The keywords could not be loaded",
    Content: ReportKeywords,
  },
  {
    title: "Opportunities",
    failure: "The opportunities could not be loaded",
    Content: ReportOpportunities,
  },
  {
    title: "Competitors",
    failure: "The competitors could not be loaded",
    Content: ReportCompetitors,
  },
  {
    title: "Listing",
    failure: "The listing could not be loaded",
    Content: ReportListing,
  },
  {
    title: "Ratings and reviews",
    failure: "The ratings and reviews could not be loaded",
    Content: ReportReviews,
  },
  {
    title: "Next steps",
    failure: "The next steps could not be loaded",
    Content: ReportNextSteps,
  },
  {
    title: "How to read this",
    failure: "The notes on the data could not be loaded",
    Content: ReportReading,
  },
];

function useReportProgress(reads: ReportReads) {
  const keywords = useCachedQueryData(reads.keywords.queryKey);
  return useQuery({
    ...reads.progress,
    refetchOnMount: "always",
    refetchOnWindowFocus: ({ state }) =>
      progressPollInterval(state, keywords) !== false,
    refetchInterval: ({ state }) => progressPollInterval(state, keywords),
  });
}

export function ReportPage({
  app: { id, country },
  day,
}: {
  app: Pick<AppDetail, "id" | "country">;
  day: string;
}) {
  const reads = useMemo(
    () => reportReads({ id, country }, day),
    [id, country, day],
  );
  const { isPending } = useReportProgress(reads);
  const [settled, setSettled] = useState(0);
  const onSettled = useCallback(
    (change: number) => setSettled((count) => count + change),
    [],
  );

  return (
    <div data-slot="report" className="page-reading flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body text-muted-foreground">
          {`Report of ${formatDay(day)}. ${UTC_DAYS_NOTE}.`}
        </p>
        <PrintReportButton ready={settled === SECTIONS.length && !isPending} />
      </div>
      {SECTIONS.map(({ title, failure, Content }) => (
        <ReportSection
          key={title}
          title={title}
          failure={failure}
          onSettled={onSettled}
        >
          <Content country={country} reads={reads} />
        </ReportSection>
      ))}
    </div>
  );
}
