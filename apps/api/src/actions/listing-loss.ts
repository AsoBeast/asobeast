import { ActionRule, isActionRule } from '@asobeast/shared';
import type { ActionContext, ActionContextApp } from './action-context';

export const LISTING_LOSS_RULES: ReadonlySet<ActionRule> = new Set<ActionRule>([
  'rank.investigate_drop',
  'rank.investigate_unexplained_drop',
  'keyword.prune',
  'keyword.defend',
  'keyword.push_to_top10',
  'keyword.add_uncovered',
  'market.improve_country',
  'serp.hold_volatile',
  'metadata.fix_lint',
  'competitor.investigate_overtake',
]);

export interface ListingSubject {
  appId: string;
  rule: string;
  country: string;
}

export function listingLost(
  app: Pick<ActionContextApp, 'delisted' | 'unlistedMarkets'>,
  rule: string,
  country: string,
): boolean {
  return (
    isActionRule(rule) &&
    LISTING_LOSS_RULES.has(rule) &&
    (app.delisted || app.unlistedMarkets.has(country))
  );
}

export const heldWhileLost = <T extends ListingSubject & { withheld?: true }>(
  app: Pick<ActionContextApp, 'delisted' | 'unlistedMarkets'>,
  detection: T,
): T =>
  listingLost(app, detection.rule, detection.country)
    ? { ...detection, withheld: true }
    : detection;

export function listingLostIn(
  context: ActionContext,
  subject: ListingSubject,
): boolean {
  const app = context.apps.find((candidate) => candidate.id === subject.appId);
  return app !== undefined && listingLost(app, subject.rule, subject.country);
}
