import type {
  AuditFactorResult,
  KeywordSort,
  PositionMapPoint,
  ReviewTheme,
  ReviewThemeKind,
  TrackedKeywordItem,
} from "@asobeast/shared";
import { scoreStatus } from "@/components/audit/audit-copy";
import { standingRows } from "@/components/competitors/standing";
import { formatNumber, pluralize } from "@/lib/format";
import { scoreValue } from "@/lib/keyword-scores";

const MAIN_PROBLEMS = 3;
const POPULAR_KEYWORDS = 25;
const UNCOVERED_KEYWORDS = 10;
const RIVALS = 5;
const THEMES = 5;

export interface Shortened<T> {
  shown: T[];
  total: number;
}

export const shorten = <T>(
  items: readonly T[],
  limit: number,
): Shortened<T> => ({ shown: items.slice(0, limit), total: items.length });

export function shortenedLine(
  { shown, total }: Shortened<unknown>,
  noun: string,
): string {
  const counted = pluralize(total, noun);
  return shown.length === total
    ? counted
    : `${formatNumber(shown.length)} of ${counted}`;
}

export function weakestFactors(
  factors: readonly AuditFactorResult[],
): Shortened<AuditFactorResult> {
  const weak = factors
    .flatMap((factor) =>
      factor.score === null || scoreStatus(factor.score) === "pass"
        ? []
        : [{ factor, score: factor.score }],
    )
    .sort((a, b) => a.score - b.score || b.factor.weight - a.factor.weight)
    .map(({ factor }) => factor);
  return shorten(weak, MAIN_PROBLEMS);
}

const highestFirst =
  (figure: KeywordSort) =>
  (a: TrackedKeywordItem, b: TrackedKeywordItem): number =>
    (scoreValue(b, figure) ?? -1) - (scoreValue(a, figure) ?? -1) ||
    a.text.localeCompare(b.text, "en");

export const popularKeywords = (
  keywords: readonly TrackedKeywordItem[],
): Shortened<TrackedKeywordItem> =>
  shorten(
    keywords.filter(({ active }) => active).sort(highestFirst("traffic")),
    POPULAR_KEYWORDS,
  );

export const uncoveredKeywords = (
  keywords: readonly TrackedKeywordItem[],
): Shortened<TrackedKeywordItem> =>
  shorten(
    keywords
      .filter(
        ({ active, uncovered, keywordClass, possibleBrand }) =>
          active &&
          uncovered === true &&
          keywordClass !== "competitorBrand" &&
          !possibleBrand,
      )
      .sort(highestFirst("opportunity")),
    UNCOVERED_KEYWORDS,
  );

export interface ReportRivals {
  rows: PositionMapPoint[];
  rivals: Shortened<PositionMapPoint>;
}

export function reportRivals(
  points: readonly PositionMapPoint[],
): ReportRivals {
  const ranked = standingRows(points);
  const rivals = shorten(
    ranked.filter(({ isYou }) => !isYou),
    RIVALS,
  );
  return {
    rows: ranked.filter((row) => row.isYou || rivals.shown.includes(row)),
    rivals,
  };
}

export function reportThemes(
  themes: readonly ReviewTheme[],
): Record<ReviewThemeKind, Shortened<ReviewTheme>> {
  const ofKind = (kind: ReviewThemeKind) =>
    shorten(
      themes.filter((theme) => theme.kind === kind),
      THEMES,
    );
  return { complaint: ofKind("complaint"), praise: ofKind("praise") };
}
