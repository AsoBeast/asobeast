import {
  REVIEW_THEMES_BASELINE,
  type ReviewTheme,
  type ReviewThemeChange,
  type ReviewThemesComparison,
  type ReviewThemesPeriod,
} from "@asobeast/shared";
import {
  formatDay,
  formatMeasure,
  formatNumber,
  pluralize,
} from "@/lib/format";

const NAMED_CHANGES: readonly ReviewThemeChange[] = ["new", "rising", "fading"];

type Mentions = Pick<ReviewTheme, "periodMentions" | "previousMentions">;
type Comparison = ReviewThemesComparison | null | undefined;

const shareOf = (mentions: number, { reviews }: ReviewThemesPeriod): string =>
  `${formatMeasure((mentions / reviews) * 100)}%`;

export function shareWords(
  { periodMentions = 0, previousMentions = 0 }: Mentions,
  { period, previous }: ReviewThemesComparison,
): string {
  const now = `${shareOf(periodMentions, period)} of reviews`;
  return previousMentions === 0
    ? now
    : `${now}, was ${shareOf(previousMentions, previous)}`;
}

export function changeWords(
  theme: ReviewTheme,
  comparison: Comparison,
): string | null {
  const { change } = theme;
  if (!comparison || !change || !NAMED_CHANGES.includes(change)) return null;
  return `${change} · ${shareWords(theme, comparison)}`;
}

const reviewsRead = (reviews: number): string =>
  reviews < REVIEW_THEMES_BASELINE
    ? pluralize(reviews, "review")
    : `newest ${formatNumber(REVIEW_THEMES_BASELINE)} reviews`;

const periodWords = ({ from, to, reviews }: ReviewThemesPeriod): string =>
  `${formatDay(from)} to ${formatDay(to)} (${reviewsRead(reviews)})`;

export function comparisonNote(comparison: Comparison): string | null {
  if (comparison === undefined) return null;
  return comparison
    ? `${periodWords(comparison.period)} against ${periodWords(comparison.previous)}, days in UTC`
    : "Too few reviews to compare with the period before";
}
