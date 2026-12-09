import { ActionRule, isActionRule } from '@asobeast/shared';
import type { ActionContext, ActionContextApp } from './action-context';
import type { EventFacts } from './action-event-facts';
import { appListings } from './action-market-metadata';
import { ListingSubject, listingLost } from './listing-loss';

export const KEYWORD_RULES: ReadonlySet<ActionRule> = new Set<ActionRule>([
  'keyword.add_uncovered',
  'keyword.push_to_top10',
  'keyword.defend',
  'keyword.prune',
  'serp.hold_volatile',
]);

export const UNTRACKING_FIXES_RULES: ReadonlySet<ActionRule> =
  new Set<ActionRule>(['keyword.prune']);

export const MARKET_LISTING_RULES: ReadonlySet<ActionRule> =
  new Set<ActionRule>([
    'keyword.add_uncovered',
    'keyword.push_to_top10',
    'metadata.fix_lint',
  ]);

export interface ScopedSubject extends ListingSubject {
  keywordId: string | null;
  facts?: EventFacts;
}

const appOf = (
  context: ActionContext,
  subject: ScopedSubject,
): ActionContextApp | undefined =>
  context.apps.find((candidate) => candidate.id === subject.appId);

const judgesKeyword = (rule: string): boolean =>
  isActionRule(rule) &&
  KEYWORD_RULES.has(rule) &&
  !UNTRACKING_FIXES_RULES.has(rule);

const pausedKeyword = (app: ActionContextApp, subject: ScopedSubject) =>
  judgesKeyword(subject.rule) &&
  app.trackedKeywords.some(
    (keyword) => keyword.keywordId === subject.keywordId && !keyword.active,
  );

const unauditedMarket = (app: ActionContextApp, subject: ScopedSubject) =>
  isActionRule(subject.rule) &&
  MARKET_LISTING_RULES.has(subject.rule) &&
  !appListings(app).some((listing) => listing.country === subject.country);

export function cannotJudge(
  context: ActionContext,
  subject: ScopedSubject,
): boolean {
  const app = appOf(context, subject);
  return (
    app !== undefined &&
    (listingLost(app, subject.rule, subject.country) ||
      pausedKeyword(app, subject) ||
      unauditedMarket(app, subject))
  );
}

const keywordGone = (app: ActionContextApp, subject: ScopedSubject) =>
  judgesKeyword(subject.rule) &&
  subject.keywordId !== null &&
  !app.trackedKeywords.some(
    (keyword) => keyword.keywordId === subject.keywordId,
  );

const competitorGone = (app: ActionContextApp, subject: ScopedSubject) => {
  const competitorAppId = subject.facts?.competitorAppId ?? null;
  return (
    subject.rule === 'competitor.investigate_overtake' &&
    competitorAppId !== null &&
    !app.competitors.some((competitor) => competitor.id === competitorAppId)
  );
};

export function subjectRemoved(
  context: ActionContext,
  subject: ScopedSubject,
): boolean {
  const app = appOf(context, subject);
  return (
    app !== undefined &&
    (keywordGone(app, subject) || competitorGone(app, subject))
  );
}
