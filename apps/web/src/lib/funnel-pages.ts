import type { StoreFunnelPage } from "@asobeast/shared";

export interface FunnelPageRow {
  title: string;
  pageViews: number;
  gets: number;
  conversion: number | null;
  ratioPercent: number | null;
}

const PERCENT = 100;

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
