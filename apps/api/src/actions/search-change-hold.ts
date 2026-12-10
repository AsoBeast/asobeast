import { ActionRule, isActionRule } from '@asobeast/shared';
import type { ActionContext } from './action-context';
import { COMPETITOR_RANKING_WINDOW_DAYS } from './action-competitors';
import type { ListingSubject } from './listing-loss';
import { DEFEND_WINDOW_DAYS } from './rules/keyword-defend';
import { PUSH_WINDOW_DAYS } from './rules/keyword-push-to-top10';
import { MARKET_WINDOW_DAYS } from './rules/market-improve-country';
import {
  REGRESSION_MEAN_DAYS,
  REGRESSION_WINDOW_DAYS,
} from './rules/rank-investigate-drop';
import { UNEXPLAINED_WINDOW_DAYS } from './rules/rank-investigate-unexplained-drop';
import { VOLATILITY_WINDOW_DAYS } from './rules/serp-volatility';
import { searchChangeWithin } from './search-change-window';

export const SEARCH_CHANGE_WINDOWS: Readonly<
  Partial<Record<ActionRule, number>>
> = {
  'rank.investigate_drop': REGRESSION_WINDOW_DAYS + REGRESSION_MEAN_DAYS,
  'rank.investigate_unexplained_drop': UNEXPLAINED_WINDOW_DAYS,
  'keyword.defend': DEFEND_WINDOW_DAYS,
  'keyword.push_to_top10': PUSH_WINDOW_DAYS,
  'serp.hold_volatile': VOLATILITY_WINDOW_DAYS,
  'market.improve_country': MARKET_WINDOW_DAYS,
  'competitor.investigate_overtake': COMPETITOR_RANKING_WINDOW_DAYS,
};

export function searchChangeInWindow(
  context: ActionContext,
  subject: ListingSubject,
  now: Date,
): boolean {
  const days = isActionRule(subject.rule)
    ? SEARCH_CHANGE_WINDOWS[subject.rule]
    : undefined;
  return (
    days !== undefined && searchChangeWithin(context, subject.appId, days, now)
  );
}
