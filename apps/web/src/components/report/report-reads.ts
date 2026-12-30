import type { AppDetail } from "@asobeast/shared";
import {
  actionsOptions,
  appDetailOptions,
  appSummaryOptions,
  auditOptions,
  competitorAnalysisOptions,
  keywordsOptions,
  metadataAuditOptions,
  ratingsHistogramOptions,
  reviewThemesOptions,
  visibilityOptions,
} from "@/lib/queries";
import { presetToRange } from "@/lib/ranges";
import { NEXT_STEP_RULES } from "./report-privacy";
import { figureOf, reportProgressOptions } from "./report-progress";

export const REPORT_RANGE = "30d";
const NEXT_STEPS = 5;

const movedTogether = <T extends object>(options: T) => ({
  ...options,
  staleTime: "static" as const,
  refetchInterval: false as const,
});

const reportFigures = (
  { id, country }: Pick<AppDetail, "id" | "country">,
  day: string,
) => ({
  audit: movedTogether(auditOptions(id)),
  summary: movedTogether(appSummaryOptions(id, country)),
  visibility: movedTogether(
    visibilityOptions(id, presetToRange(REPORT_RANGE, day), country),
  ),
  keywords: movedTogether(keywordsOptions(id, country)),
  analysis: movedTogether(competitorAnalysisOptions(id)),
  app: movedTogether(appDetailOptions(id)),
  listing: movedTogether(metadataAuditOptions(id)),
  histogram: movedTogether(ratingsHistogramOptions(id)),
  themes: movedTogether(reviewThemesOptions(id, {})),
  actions: movedTogether(
    actionsOptions(
      {
        status: ["OPEN"],
        priority: ["critical", "high"],
        country,
        rule: NEXT_STEP_RULES,
        limit: NEXT_STEPS,
      },
      id,
    ),
  ),
});

export function reportReads(
  app: Pick<AppDetail, "id" | "country">,
  day: string,
) {
  const figures = reportFigures(app, day);
  const actions = figureOf(figures.actions);
  const audit = figureOf(figures.audit);
  return {
    ...figures,
    progress: reportProgressOptions(
      app.id,
      [
        audit,
        figureOf(figures.summary),
        figureOf(figures.visibility),
        figureOf(figures.keywords),
        figureOf(figures.analysis),
        figureOf(figures.app),
        figureOf(figures.listing),
        figureOf(figures.histogram),
        figureOf(figures.themes),
        actions,
      ],
      { actions, audit },
    ),
  };
}

export type ReportReads = ReturnType<typeof reportReads>;
