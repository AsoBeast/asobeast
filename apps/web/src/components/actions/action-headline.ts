import { ACTION_RULE_TITLES, asksPossibleBrand } from "@asobeast/shared";
import type {
  ActionItem,
  ActionRule,
  ChangeField,
  RankInvestigateDropEvidence,
  RankInvestigateUnexplainedDropEvidence,
} from "@asobeast/shared";
import {
  formatCountry,
  formatList,
  formatMeasure,
  formatMeasureFixed,
  pluralize,
} from "@/lib/format";
import { METADATA_FIELD_LABELS } from "@/lib/metadata-display";
import { waitsToChange } from "./action-waiting";

export const CHANGE_FIELD_WORD: Record<ChangeField, string> = {
  title: "title",
  subtitle: "subtitle",
  summary: "short description",
  description: "description",
  version: "version",
  price: "price",
  screenshots: "screenshots",
  screenshotImages: "screenshot images",
  screenshotCaptions: "screenshot captions",
  icon: "icon",
  whatsNew: "what's new",
  inAppEvents: "in-app events",
  featuring: "featuring",
  editorsChoice: "editors' choice",
};

const quoted = (text: string): string => `"${text}"`;

const measure = (value: number): string =>
  formatMeasure(Math.round(value * 10) / 10);

export function changedFields(fields: readonly ChangeField[]): string {
  return formatList(fields.map((field) => CHANGE_FIELD_WORD[field]));
}

function degradedHeadline(item: ActionItem): string {
  const title = ACTION_RULE_TITLES[item.rule];
  const keyword = item.scope.keywordText;
  return keyword ? `${title}: ${quoted(keyword)}` : title;
}

function unexplainedHeadline(
  evidence: RankInvestigateUnexplainedDropEvidence,
): string {
  const country = formatCountry(evidence.country);
  return evidence.visibilityDelta < 1 && evidence.droppedKeywords.length > 0
    ? `Find out why ${pluralize(evidence.droppedKeywords.length, "keyword")} fell in ${country}`
    : `Find out why visibility fell ${measure(evidence.visibilityDelta)} points in ${country}`;
}

function dropHeadline(evidence: RankInvestigateDropEvidence): string {
  const fields = changedFields(evidence.fields);
  return evidence.visibilityDelta
    ? `Investigate the ${measure(Math.abs(evidence.visibilityDelta))} point drop after your ${fields} change`
    : `Investigate ${pluralize(evidence.droppedKeywords.length, "keyword drop")} after your ${fields} change`;
}

const KEYWORD_RULES: readonly ActionRule[] = [
  "keyword.add_uncovered",
  "keyword.defend",
  "keyword.prune",
  "serp.hold_volatile",
  "keyword.push_to_top10",
];

export function actionHeadline(item: ActionItem): string {
  const { evidence } = item;
  if (evidence === null) return degradedHeadline(item);
  const keyword = item.scope.keywordText;
  if (keyword === null && KEYWORD_RULES.includes(evidence.rule)) {
    return ACTION_RULE_TITLES[evidence.rule];
  }
  const subject = quoted(keyword ?? "");
  if (asksPossibleBrand(evidence)) {
    return `Check whether ${subject} is another app's name`;
  }
  if (waitsToChange(item)) {
    return `Leave your listing as it is for ${subject}`;
  }

  switch (evidence.rule) {
    case "keyword.add_uncovered":
      return `Add ${subject} to your metadata`;
    case "keyword.defend":
      return evidence.entrants.length > 0
        ? `Defend ${subject}: ${pluralize(evidence.entrants.length, "new app")} in the top 10`
        : `Defend ${subject} in the top 10`;
    case "keyword.prune":
      return `Retire ${subject}: ranked on ${evidence.rankedDays} of ${evidence.checkedDays} days`;
    case "rank.investigate_drop":
      return dropHeadline(evidence);
    case "serp.hold_volatile":
      return `Hold changes on ${subject} while its results are volatile`;
    case "audit.fix_factor":
      return `Raise ${evidence.factorLabel} from ${measure(evidence.score)} of 10`;
    case "reviews.investigate_theme":
      return `Look into ${quoted(evidence.theme)} in reviews of ${evidence.version ?? "the latest version"}`;
    case "market.improve_country":
      return `Close the ${measure(evidence.gap)} point visibility gap in ${formatCountry(evidence.country)}`;
    case "keyword.push_to_top10":
      return `Push ${subject} from #${evidence.latestPosition} into the top 10`;
    case "rank.investigate_unexplained_drop":
      return unexplainedHeadline(evidence);
    case "competitor.investigate_overtake":
      return `${evidence.competitorName ?? "A competitor"} changed its ${changedFields(evidence.fields)} and passed you on ${pluralize(evidence.keywords.length, "keyword")}`;
    case "reviews.investigate_rating_decline":
      return `Review scores fell from ${formatMeasureFixed(evidence.baselineAverage)} to ${formatMeasureFixed(evidence.recentAverage)} in the last ${evidence.recentDays} days`;
    case "reviews.reply_negative":
      return `Reply to ${pluralize(evidence.unanswered, "unanswered low review")}`;
    case "listing.ship_update":
      return `Ship an update: the last one was ${formatMeasure(evidence.daysSinceUpdate)} days ago`;
    case "conversion.investigate_drop":
      return `Fewer Get taps while page views held in ${evidence.country.toUpperCase()}`;
    case "listing.cpp_underperforms":
      return `"${evidence.pageTitle}" converts below your default product page`;
    case "metadata.fix_lint":
      return `Fix ${pluralize(evidence.issues.length, "text problem")} in your ${METADATA_FIELD_LABELS[evidence.field].toLowerCase()}`;
    default: {
      const never: never = evidence;
      return never;
    }
  }
}
