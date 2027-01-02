import type { StoreFunnelPage } from "@asobeast/shared";

export interface FunnelPageRow {
  title: string;
  pageViews: number;
  gets: number;
  conversion: number | null;
  ratioPercent: number | null;
}

const PERCENT = 100;
const NO_RATIO = "No conversion to compare with the default page";
const NO_DEFAULT_RATIO = "The default page has no conversion in these days";

export function funnelPageRows(
  pages: readonly StoreFunnelPage[] | undefined,
): FunnelPageRow[] {
  return (pages ?? []).map((page) => ({
    title: page.title,
    pageViews: page.counts.pageViews,
    gets: page.counts.gets,
    conversion: page.counts.conversion,
    ratioPercent: page.ratio === null ? null : Math.round(page.ratio * PERCENT),
  }));
}

export const hasPageFigures = (
  page: Pick<FunnelPageRow, "pageViews" | "gets">,
): boolean => page.pageViews !== 0 || page.gets !== 0;

export const missingRatioReason = (conversion: number | null): string =>
  conversion === null ? NO_RATIO : NO_DEFAULT_RATIO;

export const hasReportedRatio = (rows: readonly FunnelPageRow[]): boolean =>
  rows.some((row) => row.ratioPercent !== null);
