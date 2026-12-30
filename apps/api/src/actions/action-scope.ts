import { ActionRule, isActionRule } from '@asobeast/shared';
import {
  ANCHOR_MAX_DAYS_BY_RULE,
  anchorExpired,
  isAnchoredRule,
  smallRankFallRanOut,
} from './action-anchors';
import { showsFixed } from './action-confirmation';
import type { ActionContext, ActionContextApp } from './action-context';
import type { EventFacts } from './action-event-facts';
import { appListings } from './action-market-metadata';
import { listingLost } from './listing-loss';
import { OVERTAKE_WINDOW_DAYS } from './rules/competitor-investigate-overtake';
import { REGRESSION_WINDOW_DAYS } from './rules/rank-investigate-drop';
import { windowStart } from './rules/window';
import { searchChangeInWindow } from './search-change-hold';
import { ListingReadSubject, unreadListing } from './unread-listing';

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

export interface ScopedSubject extends ListingReadSubject {
  fingerprint?: string;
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

const keywordGone = (app: ActionContextApp, subject: ScopedSubject) =>
  judgesKeyword(subject.rule) &&
  subject.keywordId !== null &&
  !app.trackedKeywords.some(
    (keyword) => keyword.keywordId === subject.keywordId,
  );

const marketGone = (app: ActionContextApp, subject: ScopedSubject) =>
  subject.rule === 'metadata.fix_lint' &&
  subject.country !== app.country &&
  !app.trackedKeywords.some(
    (keyword) => keyword.active && keyword.country === subject.country,
  );

export function cannotJudge(
  context: ActionContext,
  subject: ScopedSubject,
  now: Date,
): boolean {
  const app = appOf(context, subject);
  return (
    app !== undefined &&
    (listingLost(app, subject.rule, subject.country) ||
      pausedKeyword(app, subject) ||
      unreadListing(app, subject) ||
      (unauditedMarket(app, subject) &&
        !keywordGone(app, subject) &&
        !marketGone(app, subject)) ||
      (searchChangeInWindow(context, subject, now) &&
        !subjectRemoved(context, subject) &&
        !eventAgedOut(context, subject, now)))
  );
}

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
    (keywordGone(app, subject) ||
      competitorGone(app, subject) ||
      marketGone(app, subject))
  );
}

export const EVENT_WINDOW_DAYS: Readonly<Partial<Record<ActionRule, number>>> =
  {
    'rank.investigate_drop': REGRESSION_WINDOW_DAYS,
    'competitor.investigate_overtake': OVERTAKE_WINDOW_DAYS,
  };

const changeLeftWindow = (subject: ScopedSubject, now: Date): boolean => {
  const days = isActionRule(subject.rule)
    ? EVENT_WINDOW_DAYS[subject.rule]
    : undefined;
  const changedAt = subject.facts?.changedAt ?? null;
  return (
    days !== undefined &&
    changedAt !== null &&
    changedAt < windowStart(now, days)
  );
};

const versionMovedOn = (app: ActionContextApp, subject: ScopedSubject) => {
  const version = subject.facts?.version ?? null;
  return (
    subject.rule === 'reviews.investigate_theme' &&
    version !== null &&
    version !== app.latestVersion
  );
};

export function eventAgedOut(
  context: ActionContext,
  subject: ScopedSubject,
  now: Date,
): boolean {
  const app = appOf(context, subject);
  return (
    app !== undefined &&
    (changeLeftWindow(subject, now) || versionMovedOn(app, subject))
  );
}

function anchorRanOut(
  context: ActionContext,
  subject: ScopedSubject,
  now: Date,
): boolean {
  const app = appOf(context, subject);
  if (app === undefined || subject.fingerprint === undefined) return false;
  if (!isAnchoredRule(subject.rule)) return false;
  const anchor = app.anchors.get(subject.fingerprint);
  return (
    anchor !== undefined &&
    (smallRankFallRanOut(anchor, now) ||
      anchorExpired(anchor, now, ANCHOR_MAX_DAYS_BY_RULE[subject.rule]))
  );
}

const fixUnproven = (
  context: ActionContext,
  subject: ScopedSubject,
  now: Date,
): boolean => {
  const app = appOf(context, subject);
  return app !== undefined && !showsFixed(app, subject, now);
};

export const cannotConfirm = (
  context: ActionContext,
  subject: ScopedSubject,
  now: Date,
): boolean =>
  subjectRemoved(context, subject) ||
  eventAgedOut(context, subject, now) ||
  anchorRanOut(context, subject, now) ||
  fixUnproven(context, subject, now);
