import { ACTION_RULES, ActionRule } from '@asobeast/shared';
import { Store } from '@prisma/client';
import { COMPETITOR_RANKING_WINDOW_DAYS } from './action-competitors';
import { MARKET_WINDOW_DAYS } from './rules/market-improve-country';
import { OVERTAKE_WINDOW_DAYS } from './rules/competitor-investigate-overtake';
import { DEFEND_WINDOW_DAYS } from './rules/keyword-defend';
import { PUSH_WINDOW_DAYS } from './rules/keyword-push-to-top10';
import {
  REGRESSION_MEAN_DAYS,
  REGRESSION_WINDOW_DAYS,
} from './rules/rank-investigate-drop';
import { UNEXPLAINED_WINDOW_DAYS } from './rules/rank-investigate-unexplained-drop';
import { actionContext, contextApp } from './rules/rule-context.fixture';
import { VOLATILITY_WINDOW_DAYS } from './rules/serp-volatility';
import { dateDaysAgo, windowStart } from './rules/window';
import {
  SEARCH_CHANGE_WINDOWS,
  searchChangeInWindow,
} from './search-change-hold';

const NOW = new Date('2026-12-09T12:00:00.000Z');
const DAY_MS = 86_400_000;

const midnight = (date: string): Date => new Date(`${date}T00:00:00Z`);

const contextWith = (changes: Array<[Store, Date]>) =>
  actionContext([contextApp()], {
    searchRevisionChanges: new Map(
      changes.map(([store, changedAt]) => [store, [changedAt]]),
    ),
  });

const changeOn = (date: Date) => contextWith([['APP_STORE', date]]);

const subject = (rule: string) => ({ appId: 'app_1', rule, country: 'us' });

describe('searchChangeInWindow', () => {
  describe.each(Object.entries(SEARCH_CHANGE_WINDOWS))('%s', (rule, days) => {
    it('holds it for a change on the first day of its window', () => {
      expect(
        searchChangeInWindow(
          changeOn(midnight(windowStart(NOW, days ?? 0))),
          subject(rule),
          NOW,
        ),
      ).toBe(true);
    });

    it('lets it go for a change the day before its window', () => {
      expect(
        searchChangeInWindow(
          changeOn(midnight(dateDaysAgo(NOW, days ?? 0))),
          subject(rule),
          NOW,
        ),
      ).toBe(false);
    });
  });

  it('names the seven position comparing rules', () => {
    expect(Object.keys(SEARCH_CHANGE_WINDOWS).sort()).toEqual(
      [
        'competitor.investigate_overtake',
        'keyword.defend',
        'keyword.push_to_top10',
        'market.improve_country',
        'rank.investigate_drop',
        'rank.investigate_unexplained_drop',
        'serp.hold_volatile',
      ].sort(),
    );
  });

  it('ties each window to its rule constant', () => {
    expect(SEARCH_CHANGE_WINDOWS).toEqual({
      'rank.investigate_drop': REGRESSION_WINDOW_DAYS + REGRESSION_MEAN_DAYS,
      'rank.investigate_unexplained_drop': UNEXPLAINED_WINDOW_DAYS,
      'keyword.defend': DEFEND_WINDOW_DAYS,
      'keyword.push_to_top10': PUSH_WINDOW_DAYS,
      'serp.hold_volatile': VOLATILITY_WINDOW_DAYS,
      'market.improve_country': MARKET_WINDOW_DAYS,
      'competitor.investigate_overtake': COMPETITOR_RANKING_WINDOW_DAYS,
    });
    expect(COMPETITOR_RANKING_WINDOW_DAYS).toBeGreaterThanOrEqual(
      OVERTAKE_WINDOW_DAYS,
    );
  });

  it.each(
    ACTION_RULES.filter((rule: ActionRule) => !(rule in SEARCH_CHANGE_WINDOWS)),
  )('never holds %s', (rule) => {
    expect(searchChangeInWindow(changeOn(NOW), subject(rule), NOW)).toBe(false);
  });

  it('ignores a change of the other store', () => {
    expect(
      searchChangeInWindow(
        contextWith([['GOOGLE_PLAY', NOW]]),
        subject('keyword.defend'),
        NOW,
      ),
    ).toBe(false);
  });

  it('ignores a change that has not happened yet', () => {
    expect(
      searchChangeInWindow(
        changeOn(new Date(NOW.getTime() + DAY_MS)),
        subject('keyword.defend'),
        NOW,
      ),
    ).toBe(false);
  });

  it('holds nothing for an app the context lacks', () => {
    expect(
      searchChangeInWindow(
        changeOn(NOW),
        { ...subject('keyword.defend'), appId: 'app_other' },
        NOW,
      ),
    ).toBe(false);
  });

  it('holds nothing for a rule it does not know', () => {
    expect(
      searchChangeInWindow(changeOn(NOW), subject('unknown.rule'), NOW),
    ).toBe(false);
  });
});
