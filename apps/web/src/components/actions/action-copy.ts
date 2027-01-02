import {
  CHANGE_FIELD_LABELS,
  RANK_DEPTH,
  type ActionCategory,
  type ActionEvidence,
  type ActionPriority,
  type ActionRule,
  type ActionStatus,
  type ConversionInvestigateDropEvidence,
  type KeywordPruneEvidence,
  type RankInvestigateDropEvidence,
  type ReviewsInvestigateRatingDeclineEvidence,
} from "@asobeast/shared";
import {
  formatCountry,
  formatDay,
  formatList,
  formatMeasure,
  pluralize,
} from "@/lib/format";
import { METADATA_FIELD_LABELS } from "@/lib/metadata-display";

const measure = (value: number | null): string =>
  value === null ? "—" : formatMeasure(value);

export const measuredDays = (value: number): string =>
  `${formatMeasure(value)} ${value === 1 ? "day" : "days"}`;

export const percent = (ratio: number | null): string =>
  ratio === null ? "—" : `${(ratio * 100).toFixed(1)}%`;

export const ACTION_RULE_LABEL: Record<ActionRule, string> = {
  "keyword.add_uncovered": "Uncovered keywords",
  "keyword.defend": "Keywords to defend",
  "keyword.prune": "Keywords to prune",
  "rank.investigate_drop": "Rank drops",
  "serp.hold_volatile": "Volatile results",
  "audit.fix_factor": "Weak audit factors",
  "reviews.investigate_theme": "Review themes",
  "market.improve_country": "Underperforming markets",
  "keyword.push_to_top10": "Near the top 10",
  "metadata.fix_lint": "Listing text problems",
  "rank.investigate_unexplained_drop": "Unexplained drops",
  "competitor.investigate_overtake": "Competitor overtakes",
  "reviews.investigate_rating_decline": "Rating declines",
  "reviews.reply_negative": "Unanswered reviews",
  "listing.ship_update": "Stale listings",
  "conversion.investigate_drop": "Conversion drops",
  "listing.cpp_underperforms": "Weak product pages",
};

export const ACTION_PRIORITY_LABEL: Record<ActionPriority, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const ACTION_PRIORITY_TONE: Record<ActionPriority, string> = {
  critical: "text-priority-critical",
  high: "text-priority-high",
  medium: "text-priority-medium",
  low: "text-priority-low",
};

export const ACTION_CATEGORY_LABEL: Record<ActionCategory, string> = {
  metadata: "Metadata",
  competition: "Competition",
  regression: "Regression",
  conversion: "Conversion",
  reputation: "Reputation",
  markets: "Markets",
  hygiene: "Hygiene",
};

export const ACTION_STATUS_LABEL: Record<ActionStatus, string> = {
  OPEN: "Open",
  SNOOZED: "Snoozed",
  DONE: "Done",
  DISMISSED: "Dismissed",
  RESOLVED: "Resolved",
};

export function reportedSince(
  evidence: ActionEvidence,
  seenAt?: string,
): string | null {
  if (!("since" in evidence) || !evidence.since || !seenAt) return null;
  return evidence.since < seenAt.slice(0, 10) ? evidence.since : null;
}

const TRAFFIC_ROSE_SHARE = 0.1;

function dropSummary(evidence: RankInvestigateDropEvidence): string {
  const fields = formatList(
    evidence.fields.map((field) => CHANGE_FIELD_LABELS[field].toLowerCase()),
  );
  const day = formatDay(evidence.changedAt);
  const fell = evidence.droppedKeywords.length;
  if (fell === 0) {
    return `You changed your ${fields} on ${day}, and visibility fell from ${measure(evidence.visibilityBefore)} to ${measure(evidence.visibilityAfter)}.`;
  }
  return `You changed your ${fields} on ${day} and ${pluralize(fell, "tracked keyword")} fell.`;
}

function ratingSummary(
  evidence: ReviewsInvestigateRatingDeclineEvidence,
): string {
  const { recentDays, release } = evidence;
  const recent = measure(evidence.recentAverage);
  const baseline = measure(evidence.baselineAverage);
  const fellIn = evidence.markets?.length ?? 0;
  const markets =
    fellIn > 0
      ? ` The rating fell in ${pluralize(fellIn, "App Store market")} over the same days.`
      : "";
  if (release) {
    return `Reviews from the last ${recentDays} days average ${recent} against ${baseline} before, since version ${release.version}, released ${formatDay(release.releasedOn)}.${markets}`;
  }
  if (fellIn > 0) {
    return `Reviews from the last ${recentDays} days average ${recent} against ${baseline} before.${markets}`;
  }
  return `Reviews from the last ${recentDays} days average ${recent} against ${baseline} before, with no single complaint theme behind it.`;
}

function conversionSummary(
  evidence: ConversionInvestigateDropEvidence,
): string {
  const before = evidence.pageViewConversionBefore;
  const after = evidence.pageViewConversionAfter;
  if (typeof before !== "number" || typeof after !== "number") {
    return `Get taps averaged ${measure(evidence.getsAfter)} a day over the last ${evidence.windowDays} complete days against ${measure(evidence.getsBefore)} before, while product page views held at ${measure(evidence.pageViewsAfter)} against ${measure(evidence.pageViewsBefore)}.`;
  }
  const rate = `Get taps per product page view fell from ${percent(before)} to ${percent(after)} over the last ${evidence.windowDays} days.`;
  const rose =
    evidence.pageViewsAfter >
    evidence.pageViewsBefore * (1 + TRAFFIC_ROSE_SHARE);
  return rose
    ? `${rate} Product page views rose from ${measure(evidence.pageViewsBefore)} to ${measure(evidence.pageViewsAfter)} a day in the same days.`
    : rate;
}

export function summarizeEvidence(
  evidence: ActionEvidence,
  seenAt?: string,
): string {
  const since = reportedSince(evidence, seenAt);
  switch (evidence.rule) {
    case "keyword.add_uncovered":
      return `Opportunity ${measure(evidence.opportunity)} with volume ${measure(evidence.volume)}, and no indexed field contains it.`;
    case "keyword.defend":
      return `${measure(evidence.entrants.length)} new apps entered the top 10, ${measure(evidence.entrantsAtOrAbove)} of them at or above you.`;
    case "keyword.prune":
      return `Ranked on ${measure(evidence.rankedDays)} of ${measure(evidence.checkedDays)} checks and costs ${measure(evidence.dailyRequestsSaved)} request per day.`;
    case "rank.investigate_drop":
      return dropSummary(evidence);
    case "serp.hold_volatile":
      return `These results churn at ${measure(evidence.volatility)}/100, so today's movement is not a reliable signal.`;
    case "audit.fix_factor":
      return `${evidence.factorLabel} scored ${measure(evidence.score)}/10 at weight ${measure(evidence.weight)} in the audit of ${evidence.auditDate}.`;
    case "reviews.investigate_theme":
      return `"${evidence.theme}" appears in ${measure(evidence.mentions)} negative reviews of ${evidence.version ?? "the latest version"}, up from ${measure(evidence.previousMentions)}.`;
    case "market.improve_country":
      return `${evidence.country.toUpperCase()} sits ${measure(evidence.gap)} visibility points behind ${evidence.homeCountry.toUpperCase()}. Investigate this market.`;
    case "keyword.push_to_top10":
      return `Ranks #${evidence.latestPosition} with volume ${measure(evidence.volume)} and sat between 11 and 20 on ${measure(evidence.daysInBand)} of ${measure(evidence.windowDays)} days, but only a weaker field contains it.`;
    case "rank.investigate_unexplained_drop":
      if (since) {
        return `Visibility in ${formatCountry(evidence.country)} is still down, reported since ${formatDay(since)}: ${measure(evidence.visibilityBefore)} before the drop, ${measure(evidence.visibilityAfter)} now.`;
      }
      return `${evidence.country.toUpperCase()} visibility fell from ${measure(evidence.visibilityBefore)} to ${measure(evidence.visibilityAfter)} and ${pluralize(evidence.droppedKeywords.length, "keyword")} fell, with no change of yours to explain it.`;
    case "competitor.investigate_overtake":
      return `${evidence.competitorName ?? "A competitor"} changed its listing on ${formatDay(evidence.changedAt)} and has stayed ahead of you on ${pluralize(evidence.keywords.length, "keyword")} since.`;
    case "reviews.investigate_rating_decline":
      if (since) {
        return `Your rating is still down, reported since ${formatDay(since)}: ${measure(evidence.baselineAverage)} before the drop, ${measure(evidence.recentAverage)} over the last ${evidence.recentDays} days.`;
      }
      return ratingSummary(evidence);
    case "reviews.reply_negative":
      return `${measure(evidence.unanswered)} of ${measure(evidence.checked)} low reviews checked in the last ${evidence.windowDays} days have no reply yet.`;
    case "listing.ship_update":
      return `The store last showed an update ${measure(evidence.daysSinceUpdate)} days ago${evidence.competitorMedianDays === null ? "" : `, against a competitor median of ${measuredDays(evidence.competitorMedianDays)}`}.`;
    case "conversion.investigate_drop":
      if (since) {
        return `Get taps are still down, reported since ${formatDay(since)}: ${measure(evidence.getsBefore)} a day before the drop, ${measure(evidence.getsAfter)} a day over the last ${evidence.windowDays} days.`;
      }
      return conversionSummary(evidence);
    case "listing.cpp_underperforms":
      return `"${evidence.pageTitle}" turns ${percent(evidence.pageConversion)} of its product page views into Get taps against ${percent(evidence.defaultConversion)} on the default product page over ${evidence.windowDays} complete days.`;
    case "metadata.fix_lint":
      return `${METADATA_FIELD_LABELS[evidence.field]} has ${pluralize(evidence.issues.length, "text problem")} at ${measure(evidence.chars)} of ${measure(evidence.limit)} characters.`;
    default: {
      const never: never = evidence;
      return never;
    }
  }
}

export function searchedDepth(evidence: KeywordPruneEvidence): number | null {
  const depth = evidence.checkedDepth;
  return typeof depth === "number" && depth < RANK_DEPTH ? depth : null;
}

export const ACTION_EVIDENCE_UNAVAILABLE =
  "Evidence unavailable for this stored action — it will be rebuilt on the next run.";

export const ACTION_IMPACT_CAPTION =
  "Estimated impact, computed from the evidence below. It is not a prediction of downloads, revenue or rank.";

export const ACTION_AI_DISCLAIMER =
  "AI summary of the evidence above. The recommendation, priority and impact are computed deterministically.";
