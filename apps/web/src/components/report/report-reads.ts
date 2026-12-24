import { QUERY_BOUNDS, type AppDetail } from "@asobeast/shared";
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

export const REPORT_RANGE = "30d";

export const reportReads = ({
  id,
  country,
}: Pick<AppDetail, "id" | "country">) => ({
  audit: auditOptions(id),
  summary: appSummaryOptions(id, country),
  visibility: visibilityOptions(id, presetToRange(REPORT_RANGE), country),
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
      limit: QUERY_BOUNDS.actionsLimit.max,
    },
    id,
  ),
});

export type ReportReads = ReturnType<typeof reportReads>;
