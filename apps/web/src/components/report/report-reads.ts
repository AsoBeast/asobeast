import type { AppDetail } from "@asobeast/shared";
import {
  actionsOptions,
  appDetailOptions,
  appSummaryOptions,
  auditOptions,
  competitorAnalysisOptions,
  firstRunOptions,
  keywordsOptions,
  metadataAuditOptions,
  ratingsHistogramOptions,
  reviewThemesOptions,
  visibilityOptions,
} from "@/lib/queries";
import { presetToRange } from "@/lib/ranges";
import { NEXT_STEP_RULES } from "./report-privacy";

export const REPORT_RANGE = "30d";
const NEXT_STEPS = 5;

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
  app: appDetailOptions(id),
  listing: metadataAuditOptions(id),
  histogram: ratingsHistogramOptions(id),
  themes: reviewThemesOptions(id, {}),
  actions: actionsOptions(
    {
      status: ["OPEN"],
      priority: ["critical", "high"],
      country,
      rule: NEXT_STEP_RULES,
      limit: NEXT_STEPS,
    },
    id,
  ),
});

export type ReportReads = ReturnType<typeof reportReads>;
