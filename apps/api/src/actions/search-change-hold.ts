import { ActionRule, isActionRule } from '@asobeast/shared';
import type { ActionContext } from './action-context';
import { COMPETITOR_RANKING_WINDOW_DAYS } from './action-competitors';
import type { ListingSubject } from './listing-loss';
import { DEFEND_WINDOW_DAYS } from './rules/keyword-defend';
import { PUSH_WINDOW_DAYS } from './rules/keyword-push-to-top10';
import { MARKET_WINDOW_DAYS } from './rules/market-improve-country';
import { REGRESSION_WINDOW_DAYS } from './rules/rank-investigate-drop';
import { UNEXPLAINED_WINDOW_DAYS } from './rules/rank-investigate-unexplained-drop';
import { VOLATILITY_WINDOW_DAYS } from './rules/serp-volatility';
import { windowStart } from './rules/window';

export const SEARCH_CHANGE_WINDOWS: Readonly<
  Partial<Record<ActionRule, number>>
> = {
  'rank.investigate_drop': REGRESSION_WINDOW_DAYS,
  'rank.investigate_unexplained_drop': UNEXPLAINED_WINDOW_DAYS,
  'keyword.defend': DEFEND_WINDOW_DAYS,
  'keyword.push_to_top10': PUSH_WINDOW_DAYS,
  'serp.hold_volatile': VOLATILITY_WINDOW_DAYS,
  'market.improve_country': MARKET_WINDOW_DAYS,
  'competitor.investigate_overtake': COMPETITOR_RANKING_WINDOW_DAYS,
};

const utcDate = (date: Date): string => date.toISOString().slice(0, 10);

export function searchChangeInWindow(
  context: ActionContext,
  subject: ListingSubject,
  now: Date,
): boolean {
  const days = isActionRule(subject.rule)
    ? SEARCH_CHANGE_WINDOWS[subject.rule]
    : undefined;
  const app = context.apps.find(({ id }) => id === subject.appId);
  if (days === undefined || app === undefined) return false;
  const start = windowStart(now, days);
  const today = utcDate(now);
  return (context.searchRevisionChanges.get(app.store) ?? []).some(
    (changedAt) => utcDate(changedAt) >= start && utcDate(changedAt) <= today,
  );
}
