import type { AppDetail } from "@asobeast/shared";
import {
  appSummaryOptions,
  auditOptions,
  competitorAnalysisOptions,
  firstRunOptions,
  keywordsOptions,
  visibilityOptions,
} from "@/lib/queries";
import { presetToRange } from "@/lib/ranges";

export const REPORT_RANGE = "30d";

export const reportReads = (
  { id, country }: Pick<AppDetail, "id" | "country">,
  day: string,
) => ({
  audit: auditOptions(id),
  summary: appSummaryOptions(id, country),
  visibility: visibilityOptions(id, presetToRange(REPORT_RANGE, day), country),
  keywords: keywordsOptions(id, country),
  analysis: competitorAnalysisOptions(id),
  firstRun: firstRunOptions(id),
});

export type ReportReads = ReturnType<typeof reportReads>;
