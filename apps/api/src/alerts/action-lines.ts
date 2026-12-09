import {
  ActionEvidence,
  ActionOpenedPayload,
  ActionPlacement,
  MetadataField,
} from '@asobeast/shared';
import { storeName } from './report/storefront';

const percent = (ratio: number): string => `${(ratio * 100).toFixed(1)}%`;

const PLACEMENT_FIELD_NAMES: Record<MetadataField, string> = {
  title: 'title',
  subtitle: 'subtitle',
  keywordField: 'keyword field',
  description: 'full description',
  promotionalText: 'promotional text',
  whatsNew: "what's new",
  shortDescription: 'short description',
};

const placementLine = (placements: ActionPlacement[] | undefined): string => {
  const first = placements?.[0];
  if (!first) return '';
  const verb = first.removes ? 'move' : 'add';
  return `, ${verb} to the ${PLACEMENT_FIELD_NAMES[first.field]}`;
};

const RULE_SUMMARY = (evidence: ActionEvidence): string => {
  switch (evidence.rule) {
    case 'keyword.add_uncovered':
      return `opportunity ${evidence.opportunity}, volume ${evidence.volume ?? '—'}, uncovered in ${evidence.uncoveredFields.join(', ')}${placementLine(evidence.placements)}`;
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
      return `position ${evidence.latestPosition}, ${evidence.daysInBand}/${evidence.windowDays} days in 11 to 20, covered only in ${evidence.coveredFields.join(', ')}${placementLine(evidence.placements)}`;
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
        : `last store update ${evidence.daysSinceUpdate} days ago, competitor median ${evidence.competitorMedianDays} days`;
    case 'conversion.investigate_drop':
      return `Get taps ${evidence.getsBefore} → ${evidence.getsAfter} while page views went ${evidence.pageViewsBefore} → ${evidence.pageViewsAfter}, daily means of the last ${evidence.windowDays} complete days against the ${evidence.baselineDays} before`;
    case 'listing.cpp_underperforms':
      return `"${evidence.pageTitle}" turns ${percent(evidence.pageConversion)} of its page views into Get taps against ${percent(evidence.defaultConversion)} on the default page over ${evidence.windowDays} days`;
    case 'metadata.fix_lint':
      return `${evidence.issues.length} store rule ${evidence.issues.length === 1 ? 'problem' : 'problems'} in ${evidence.field}, ${evidence.chars}/${evidence.limit} characters`;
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
  return `${actionMarketOf(payload).toUpperCase()} · ${storeName(payload.app.store)} · ${summarizeActionEvidence(payload.evidence)}`;
}
