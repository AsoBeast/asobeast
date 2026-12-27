"use client";

import { useMemo } from "react";
import type { AppDetail } from "@asobeast/shared";
import { PrintReportButton } from "@/components/app-detail/PrintReportButton";
import { formatDay } from "@/lib/format";
import { UTC_DAYS_NOTE } from "@/lib/utc-day";
import { reportReads } from "./report-reads";
import { ReportKeywords } from "./ReportKeywords";
import { ReportOpportunities } from "./ReportOpportunities";
import { ReportSection } from "./ReportSection";
import { ReportSummary } from "./ReportSummary";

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
    </div>
  );
}
