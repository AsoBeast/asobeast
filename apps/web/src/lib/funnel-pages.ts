import type {
  StoreFunnelPage,
  StoreFunnelPageRange,
  StoreFunnelSource,
} from "@asobeast/shared";
import { formatDay } from "./format";
import { dayBefore } from "./utc-day";

export type FunnelPageFigures = "reported" | "notReported" | "noSource";

export interface FunnelPageRow {
  title: string;
  pageViews: number;
  gets: number;
  conversion: number | null;
  ratioPercent: number | null;
  figures: FunnelPageFigures;
}

export const NOT_SPLIT_FIGURES = "Not split by traffic source";

export const FUNNEL_PAGE_SOURCES = [
  "all",
  "search",
  "browse",
  "referrer",
  "other",
] as const satisfies readonly StoreFunnelSource[];

export const FUNNEL_PAGE_SOURCE_LABELS: Record<StoreFunnelSource, string> = {
  all: "All traffic",
  search: "App Store search",
  browse: "App Store browsing",
  referrer: "Referrers",
  other: "Other",
};

const SOURCE_CLAUSES: Record<StoreFunnelSource, string> = {
  all: "",
  search: ", from App Store search alone",
  browse: ", from App Store browsing alone",
  referrer: ", from referrers alone",
  other: ", from other traffic alone",
};

const PERCENT = 100;
const NO_RATIO = "No conversion to compare with the default page";
const NO_DEFAULT_RATIO = "The default page has no conversion in these days";
const NOT_REPORTED = "Not reported by Apple";
const NO_CONVERSION = "No product page views";
const PAGES_WINDOW_DAYS = 28;
export const LAST_COMPLETE_PAGES_DAYS = "the last 28 complete days";

const toRatioPercent = (ratio: number | null): number | null =>
  ratio === null ? null : Math.round(ratio * PERCENT);

export function pagesPeriod(
  pagesRange: StoreFunnelPageRange | undefined,
  completeThrough: string | null,
): string {
  if (
    pagesRange === undefined ||
    (pagesRange.to === completeThrough &&
      pagesRange.from === dayBefore(pagesRange.to, PAGES_WINDOW_DAYS - 1))
  )
    return LAST_COMPLETE_PAGES_DAYS;
  return `${formatDay(pagesRange.from)} through ${formatDay(pagesRange.to)}`;
}

export const hasPageFigures = (
  page: Pick<FunnelPageRow, "pageViews" | "gets">,
): boolean => page.pageViews !== 0 || page.gets !== 0;

export const hasSplitPages = (
  pages: readonly StoreFunnelPage[] | undefined,
): boolean => (pages ?? []).some((page) => page.bySource !== undefined);

export const sourceClause = (source: StoreFunnelSource): string =>
  SOURCE_CLAUSES[source];

export const missingFiguresReason = (figures: FunnelPageFigures): string => {
  if (figures === "noSource") return NOT_SPLIT_FIGURES;
  return figures === "notReported" ? NOT_REPORTED : NO_CONVERSION;
};

export const missingRatioReason = (
  conversion: number | null,
  figures: FunnelPageFigures = "reported",
): string => {
  if (figures === "noSource") return NOT_SPLIT_FIGURES;
  return conversion === null ? NO_RATIO : NO_DEFAULT_RATIO;
};

function rowFromPage(page: StoreFunnelPage): FunnelPageRow {
  return {
    title: page.title,
    pageViews: page.counts.pageViews,
    gets: page.counts.gets,
    conversion: page.counts.conversion,
    ratioPercent: toRatioPercent(page.ratio),
    figures: hasPageFigures(page.counts) ? "reported" : "notReported",
  };
}

function rowFromSource(
  page: StoreFunnelPage,
  source: Exclude<StoreFunnelSource, "all">,
): FunnelPageRow {
  if (page.bySource === undefined) {
    return {
      title: page.title,
      pageViews: 0,
      gets: 0,
      conversion: null,
      ratioPercent: null,
      figures: "noSource",
    };
  }
  const entry = page.bySource.find((item) => item.sourceType === source);
  if (entry === undefined) {
    return {
      title: page.title,
      pageViews: 0,
      gets: 0,
      conversion: null,
      ratioPercent: null,
      figures: "notReported",
    };
  }
  return {
    title: page.title,
    pageViews: entry.counts.pageViews,
    gets: entry.counts.gets,
    conversion: entry.counts.conversion,
    ratioPercent: toRatioPercent(entry.ratio),
    figures: hasPageFigures(entry.counts) ? "reported" : "notReported",
  };
}

export function funnelPageRows(
  pages: readonly StoreFunnelPage[] | undefined,
  source: StoreFunnelSource = "all",
): FunnelPageRow[] {
  return (pages ?? []).map((page) =>
    source === "all" ? rowFromPage(page) : rowFromSource(page, source),
  );
}

export const hasReportedRatio = (rows: readonly FunnelPageRow[]): boolean =>
  rows.some((row) => row.ratioPercent !== null);
