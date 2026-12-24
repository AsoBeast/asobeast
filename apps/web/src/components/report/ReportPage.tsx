"use client";

import { useMemo } from "react";
import type { AppDetail } from "@asobeast/shared";
import { PrintReportButton } from "@/components/app-detail/PrintReportButton";
import { formatDay } from "@/lib/format";
import { UTC_DAYS_NOTE } from "@/lib/utc-day";
import { reportReads } from "./report-reads";
import { ReportCompetitors } from "./ReportCompetitors";
import { ReportKeywords } from "./ReportKeywords";
import { ReportListing } from "./ReportListing";
import { ReportNextSteps } from "./ReportNextSteps";
import { ReportOpportunities } from "./ReportOpportunities";
import { ReportReading } from "./ReportReading";
import { ReportReviews } from "./ReportReviews";
import { ReportSection } from "./ReportSection";
import { ReportSummary } from "./ReportSummary";

export function ReportPage({
  app: { id, country },
  day,
}: {
  app: Pick<AppDetail, "id" | "country">;
  day: string;
}) {
  const reads = useMemo(() => reportReads({ id, country }), [id, country]);
  const waitsFor = useMemo(
    () => Object.values(reads).map(({ queryKey }) => queryKey),
    [reads],
  );

  return (
    <div data-slot="report" className="page-reading flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body text-muted-foreground">
          {`Report of ${formatDay(day)}. ${UTC_DAYS_NOTE}.`}
        </p>
        <PrintReportButton waitsFor={waitsFor} />
      </div>
      <ReportSection title="Summary" failure="The summary could not be loaded">
        <ReportSummary reads={reads} />
      </ReportSection>
      <ReportSection
        title="Keywords"
        failure="The keywords could not be loaded"
      >
        <ReportKeywords country={country} reads={reads} />
      </ReportSection>
      <ReportSection
        title="Opportunities"
        failure="The opportunities could not be loaded"
      >
        <ReportOpportunities country={country} reads={reads} />
      </ReportSection>
      <ReportSection
        title="Competitors"
        failure="The competitors could not be loaded"
      >
        <ReportCompetitors country={country} reads={reads} />
      </ReportSection>
      <ReportSection title="Listing" failure="The listing could not be loaded">
        <ReportListing reads={reads} />
      </ReportSection>
      <ReportSection
        title="Ratings and reviews"
        failure="The ratings and reviews could not be loaded"
      >
        <ReportReviews reads={reads} />
      </ReportSection>
      <ReportSection
        title="Next steps"
        failure="The next steps could not be loaded"
      >
        <ReportNextSteps reads={reads} />
      </ReportSection>
      <ReportSection
        title="How to read this"
        failure="The notes on the data could not be loaded"
      >
        <ReportReading reads={reads} />
      </ReportSection>
    </div>
  );
}
