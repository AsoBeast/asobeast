import {
  ActionEvidence,
  ActionOpenedPayload,
  asksPossibleBrand,
  KeywordAddUncoveredEvidence,
  KeywordPushToTop10Evidence,
  MetadataField,
} from '@asobeast/shared';
import { storeName } from './report/storefront';

const percent = (ratio: number): string => `${(ratio * 100).toFixed(1)}%`;

const FIELD_NAMES: Record<MetadataField, string> = {
  title: 'title',
  subtitle: 'subtitle',
  keywordField: 'keyword field',
  description: 'full description',
  promotionalText: 'promotional text',
  whatsNew: "what's new",
  shortDescription: 'short description',
};

const namesOf = (fields: readonly MetadataField[]): string =>
  fields.map((field) => FIELD_NAMES[field]).join(', ');

const rounded = (score: number | null): string =>
  score === null ? '—' : `${Math.round(score)}`;

export const SUGGESTION_NOTE =
  'Suggestions can be wrong. Check them before you change your listing.';

function adviceLine(
  evidence: KeywordAddUncoveredEvidence | KeywordPushToTop10Evidence,
): string {
  if (asksPossibleBrand(evidence)) {
    return ", check first whether it is another app's name";
  }
  const placements = evidence.placements ?? [];
  const offered = placements.find(({ room }) => room) ?? placements[0];
  if (!offered) return '';
  const field = FIELD_NAMES[offered.field];
  if (!offered.room) {
    return `, no room in the ${field}, open the action to see which words to keep`;
  }
  return `, ${offered.removes ? 'move' : 'add'} to the ${field}`;
}

const RULE_SUMMARY = (evidence: ActionEvidence): string => {
  switch (evidence.rule) {
    case 'keyword.add_uncovered':
      return `opportunity ${rounded(evidence.opportunity)}, volume ${rounded(evidence.volume)}, uncovered in ${namesOf(evidence.uncoveredFields)}${adviceLine(evidence)}`;
    case 'keyword.defend':
      return `${evidence.entrants.length} new entrants, ${evidence.entrantsAtOrAbove} at or above you over ${evidence.observedDays}/${evidence.windowDays} days`;
    case 'keyword.prune':
      return `ranked ${evidence.rankedDays}/${evidence.checkedDays} checks, saves ${evidence.dailyRequestsSaved} request/day`;
    case 'rank.investigate_drop':
      return `changed ${evidence.fields.join(', ')} on ${evidence.changedAt}, visibility ${evidence.visibilityBefore ?? '—'} → ${evidence.visibilityAfter ?? '—'}, ${evidence.droppedKeywords.length} keywords fell`;
    case 'serp.hold_volatile':
      return `volatility ${evidence.volatility} over ${evidence.observedDays}/${evidence.windowDays} days, damped ${evidence.dampenedRules.join(', ')}`;
    case 'audit.fix_factor':
      return `${evidence.factorLabel} scored ${evidence.score}/10 at weight ${evidence.weight} on ${evidence.auditDate}`;
    case 'reviews.investigate_theme':
      return `"${evidence.theme}" in ${evidence.mentions} of ${evidence.negativeReviews} negative reviews for ${evidence.version ?? 'the latest version'} (was ${evidence.previousMentions})`;
    case 'market.improve_country':
      return `visibility ${evidence.marketVisibility} against ${evidence.homeVisibility} at home, a ${evidence.gap} point gap`;
    case 'keyword.push_to_top10':
      return `position ${evidence.latestPosition}, ${evidence.daysInBand}/${evidence.windowDays} days in 11 to 20, covered only in ${namesOf(evidence.coveredFields)}${adviceLine(evidence)}`;
    case 'rank.investigate_unexplained_drop':
      return `visibility ${evidence.visibilityBefore} → ${evidence.visibilityAfter} with no change of yours, ${evidence.droppedKeywords.length} keywords fell`;
    case 'competitor.investigate_overtake':
      return `${evidence.competitorName ?? 'a competitor'} changed ${evidence.fields.join(', ')} on ${evidence.changedAt} and passed you on ${evidence.keywords.length} keywords`;
    case 'reviews.investigate_rating_decline':
      return `review scores ${evidence.baselineAverage} → ${evidence.recentAverage} over ${evidence.recentReviews} recent reviews`;
    case 'reviews.reply_negative':
      return `${evidence.unanswered} of ${evidence.checked} checked low reviews have no reply in ${evidence.windowDays} days`;
    case 'listing.ship_update':
      return evidence.competitorMedianDays === null
        ? `last store update ${evidence.daysSinceUpdate} days ago`
        : `last store update ${evidence.daysSinceUpdate} days ago, competitor median ${evidence.competitorMedianDays} ${evidence.competitorMedianDays === 1 ? 'day' : 'days'}`;
    case 'conversion.investigate_drop':
      return `Get taps ${evidence.getsBefore} → ${evidence.getsAfter} while page views went ${evidence.pageViewsBefore} → ${evidence.pageViewsAfter}, daily means of the last ${evidence.windowDays} complete days against the ${evidence.baselineDays} before`;
    case 'listing.cpp_underperforms':
      return `"${evidence.pageTitle}" turns ${percent(evidence.pageConversion)} of its page views into Get taps against ${percent(evidence.defaultConversion)} on the default page over ${evidence.windowDays} days`;
    case 'metadata.fix_lint':
      return `${evidence.issues.length} text ${evidence.issues.length === 1 ? 'problem' : 'problems'} in ${evidence.field}, ${evidence.chars}/${evidence.limit} characters`;
    default: {
      const never: never = evidence;
      return never;
    }
  }
};

export function summarizeActionEvidence(evidence: ActionEvidence): string {
  return RULE_SUMMARY(evidence);
}

export const actionMarketOf = (payload: ActionOpenedPayload): string =>
  payload.action.country ?? payload.app.country;

export function actionScopeLine(payload: ActionOpenedPayload): string {
  return [
    actionMarketOf(payload).toUpperCase(),
    storeName(payload.app.store),
    ...(payload.keyword ? [`"${payload.keyword.text}"`] : []),
    summarizeActionEvidence(payload.evidence),
  ].join(' · ');
}
