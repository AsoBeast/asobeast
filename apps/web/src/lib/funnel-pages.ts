import type { StoreFunnelPage } from "@asobeast/shared";

export interface FunnelPageRow {
  title: string;
  pageViews: number;
  gets: number;
  conversion: number | null;
  ratioPercent: number | null;
}

const PERCENT = 100;
const DEFAULT_PAGE_TITLE = "default product page";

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

export const isDefaultPageRow = (title: string): boolean =>
  title.trim().toLowerCase() === DEFAULT_PAGE_TITLE;

export const hasPageFigures = (
  page: Pick<FunnelPageRow, "pageViews" | "gets">,
): boolean => page.pageViews !== 0 || page.gets !== 0;

export const hasReportedRatio = (rows: readonly FunnelPageRow[]): boolean =>
  rows.some((row) => row.ratioPercent !== null);
