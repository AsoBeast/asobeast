import {
  funnelConversion,
  type ListingCppUnderperformsEvidence,
} from '@asobeast/shared';
import {
  DEFAULT_PAGE_TITLE,
  shiftDate,
} from '../../store-connect/store-funnel';
import type { ActionContext, ActionContextApp } from '../action-context';
import { normalizeDiscriminator } from '../action-fingerprint';
import { clampUnit } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { wilsonUpperBound } from './wilson-bound';

export const CPP_WINDOW_DAYS = 14;
export const CPP_MIN_PAGE_VIEWS = 100;
export const CPP_MAX_RATIO = 0.8;
export const CPP_CONFIDENCE_PAGE_VIEWS = 500;

const PLACES = 10_000;
const round = (value: number): number => Math.round(value * PLACES) / PLACES;

interface PageTotals {
  title: string;
  pageViews: number;
  uniqueImpressions: number;
  gets: number;
}

const emptyTotals = (title: string): PageTotals => ({
  title,
  pageViews: 0,
  uniqueImpressions: 0,
  gets: 0,
});

interface PageGroup {
  totals: PageTotals;
  viewsBySpelling: Map<string, number>;
}

const isDefault = (title: string): boolean =>
  normalizeDiscriminator(title) === DEFAULT_PAGE_TITLE;

const byCodeUnit = (left: string, right: string): number =>
  Number(left > right) - Number(left < right);

const mostViewedSpelling = (views: ReadonlyMap<string, number>): string =>
  [...views.entries()].sort(
    ([leftTitle, leftViews], [rightTitle, rightViews]) =>
      rightViews - leftViews || byCodeUnit(leftTitle, rightTitle),
  )[0][0];

const conversionOf = (page: PageTotals): number | null =>
  funnelConversion(page.gets, page.pageViews);

function totalsOf(app: ActionContextApp): PageTotals[] {
  const through = app.funnel.completeThrough;
  const from = shiftDate(through, 1 - CPP_WINDOW_DAYS);
  const groups = new Map<string, PageGroup>();
  for (const day of app.funnel.pages) {
    if (day.date < from || day.date > through) continue;
    const key = normalizeDiscriminator(day.pageTitle);
    const group = groups.get(key) ?? {
      totals: emptyTotals(day.pageTitle),
      viewsBySpelling: new Map<string, number>(),
    };
    group.totals.pageViews += day.pageViews;
    group.totals.uniqueImpressions += day.uniqueImpressions;
    group.totals.gets += day.gets;
    group.viewsBySpelling.set(
      day.pageTitle,
      (group.viewsBySpelling.get(day.pageTitle) ?? 0) + day.pageViews,
    );
    groups.set(key, group);
  }
  return [...groups.values()].map(({ totals, viewsBySpelling }) => ({
    ...totals,
    title: mostViewedSpelling(viewsBySpelling),
  }));
}

function detection(
  app: ActionContextApp,
  page: PageTotals,
  shares: { defaultConversion: number; pageViews: number },
  pageConversionUpper: number | null,
): DetectedAction {
  const withheld = pageConversionUpper === null;
  const pageConversion = conversionOf(page) ?? 0;
  const ratio =
    shares.defaultConversion > 0
      ? pageConversion / shares.defaultConversion
      : 0;
  const evidence: ListingCppUnderperformsEvidence = {
    rule: 'listing.cpp_underperforms',
    country: app.country,
    pageTitle: page.title,
    windowDays: CPP_WINDOW_DAYS,
    pageUniqueImpressions: page.uniqueImpressions,
    pageViews: page.pageViews,
    pageConversion,
    defaultConversion: shares.defaultConversion,
    ratio: round(ratio),
    ...(withheld ? {} : { pageConversionUpper: round(pageConversionUpper) }),
  };
  return {
    rule: 'listing.cpp_underperforms',
    appId: app.id,
    store: app.store,
    country: app.country,
    keywordId: null,
    discriminator: page.title,
    terms: withheld
      ? { reach: 0, severity: 0, confidence: 0 }
      : {
          reach: round(
            clampUnit(page.pageViews / Math.max(shares.pageViews, 1)),
          ),
          severity: round(clampUnit(1 - ratio)),
          confidence: clampUnit(page.pageViews / CPP_CONFIDENCE_PAGE_VIEWS),
        },
    evidence,
    ...(withheld ? { withheld: true as const } : {}),
  };
}

function seenPages(app: ActionContextApp, recent: PageTotals[]): PageTotals[] {
  const spellings = new Map<string, string>();
  for (const { pageTitle } of app.funnel.pages) {
    const key = normalizeDiscriminator(pageTitle);
    const first = spellings.get(key);
    if (first === undefined || byCodeUnit(pageTitle, first) < 0) {
      spellings.set(key, pageTitle);
    }
  }
  return [...spellings.entries()]
    .filter(([key]) => key !== DEFAULT_PAGE_TITLE)
    .map(
      ([key, title]) =>
        recent.find((page) => normalizeDiscriminator(page.title) === key) ??
        emptyTotals(title),
    );
}

function detectForApp(app: ActionContextApp): DetectedAction[] {
  const recent = totalsOf(app);
  const pages = seenPages(app, recent);
  const base = recent.find((page) => isDefault(page.title));
  const defaultConversion =
    base && base.pageViews >= CPP_MIN_PAGE_VIEWS ? conversionOf(base) : null;
  const shares = {
    defaultConversion: defaultConversion ?? 0,
    pageViews: recent.reduce((sum, page) => sum + page.pageViews, 0),
  };
  return pages.flatMap((page) => {
    if (
      !app.funnel.reporting ||
      !defaultConversion ||
      page.pageViews < CPP_MIN_PAGE_VIEWS
    ) {
      return [detection(app, page, shares, null)];
    }
    const pageConversion = conversionOf(page) ?? 0;
    if (pageConversion / defaultConversion >= CPP_MAX_RATIO) return [];
    const upper = wilsonUpperBound(page.gets, page.pageViews);
    if (upper < defaultConversion * CPP_MAX_RATIO)
      return [detection(app, page, shares, upper)];
    return page.pageViews < CPP_CONFIDENCE_PAGE_VIEWS
      ? [detection(app, page, shares, null)]
      : [];
  });
}

export function detectListingCppUnderperforms(
  context: ActionContext,
): DetectedAction[] {
  return context.apps.flatMap(detectForApp);
}

export const listingCppUnderperformsDetector: ActionDetector = {
  rule: 'listing.cpp_underperforms',
  detect: detectListingCppUnderperforms,
};
