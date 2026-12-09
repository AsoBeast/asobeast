import type { ActionRule } from '@asobeast/shared';
import type { ActionContextApp } from './action-context';
import {
  cannotJudge,
  KEYWORD_RULES,
  ScopedSubject,
  subjectRemoved,
} from './action-scope';
import { LISTING_LOSS_RULES } from './listing-loss';
import {
  actionContext,
  contextApp,
  marketEntry,
  trackedKeyword,
} from './rules/rule-context.fixture';

const subject = (
  rule: ActionRule,
  overrides: Partial<ScopedSubject> = {},
): ScopedSubject => ({
  appId: 'app_1',
  rule,
  country: 'us',
  keywordId: 'kw_1',
  ...overrides,
});

const contextOf = (overrides: Partial<ActionContextApp> = {}) =>
  actionContext([contextApp(overrides)]);

const withKeyword = (active: boolean) =>
  contextOf({
    trackedKeywords: [trackedKeyword({ keywordId: 'kw_1', active })],
  });

const JUDGED_KEYWORD_RULES = [...KEYWORD_RULES].filter(
  (rule) => rule !== 'keyword.prune',
);

describe('cannotJudge', () => {
  it.each([...LISTING_LOSS_RULES])('holds %s of a delisted app', (rule) => {
    expect(
      cannotJudge(
        contextOf({ delisted: true, trackedKeywords: [trackedKeyword()] }),
        subject(rule),
      ),
    ).toBe(true);
  });

  it('judges a lint action of a delisted app', () => {
    expect(
      cannotJudge(contextOf({ delisted: true }), subject('metadata.fix_lint')),
    ).toBe(false);
  });

  it.each([...KEYWORD_RULES])('judges %s of an active keyword', (rule) => {
    expect(cannotJudge(withKeyword(true), subject(rule))).toBe(false);
  });

  it.each(JUDGED_KEYWORD_RULES)('holds %s of a paused keyword', (rule) => {
    expect(cannotJudge(withKeyword(false), subject(rule))).toBe(true);
  });

  it('judges a prune action of a paused keyword', () => {
    expect(cannotJudge(withKeyword(false), subject('keyword.prune'))).toBe(
      false,
    );
  });

  it('never holds a rule outside the keyword rules for a paused keyword', () => {
    expect(
      cannotJudge(
        withKeyword(false),
        subject('rank.investigate_unexplained_drop'),
      ),
    ).toBe(false);
  });

  it.each([
    'keyword.add_uncovered',
    'keyword.push_to_top10',
    'metadata.fix_lint',
  ] as const)('holds %s of a market the run did not audit', (rule) => {
    const de = subject(rule, { country: 'de', keywordId: null });

    expect(cannotJudge(contextOf(), de)).toBe(true);
    expect(
      cannotJudge(contextOf({ marketMetadata: [marketEntry('de')] }), de),
    ).toBe(false);
    expect(cannotJudge(contextOf(), { ...de, country: 'us' })).toBe(false);
  });

  it('judges a defend action of a market without a listing entry', () => {
    expect(
      cannotJudge(
        contextOf(),
        subject('keyword.defend', { country: 'de', keywordId: null }),
      ),
    ).toBe(false);
  });

  it('judges nothing of an app the run did not load', () => {
    expect(
      cannotJudge(
        withKeyword(false),
        subject('keyword.defend', { appId: 'app_2' }),
      ),
    ).toBe(false);
  });
});

describe('subjectRemoved', () => {
  it.each(JUDGED_KEYWORD_RULES)(
    'reads %s of a deleted keyword as removed',
    (rule) => {
      expect(subjectRemoved(contextOf(), subject(rule))).toBe(true);
      expect(subjectRemoved(withKeyword(false), subject(rule))).toBe(false);
    },
  );

  it('never reads a prune action as removed', () => {
    expect(subjectRemoved(contextOf(), subject('keyword.prune'))).toBe(false);
  });

  it('never reads a row without a keyword as removed', () => {
    expect(
      subjectRemoved(
        contextOf(),
        subject('keyword.defend', { keywordId: null }),
      ),
    ).toBe(false);
  });

  it('reads an overtake action of a competitor no longer tracked as removed', () => {
    const overtake = subject('competitor.investigate_overtake', {
      keywordId: null,
      facts: { competitorAppId: 'cmp_1' },
    });

    expect(subjectRemoved(contextOf(), overtake)).toBe(true);
    expect(
      subjectRemoved(
        contextOf({ competitors: [{ id: 'cmp_1', name: null }] }),
        overtake,
      ),
    ).toBe(false);
    expect(subjectRemoved(contextOf(), { ...overtake, facts: undefined })).toBe(
      false,
    );
  });

  it('reads nothing of an app the run did not load as removed', () => {
    expect(
      subjectRemoved(
        contextOf(),
        subject('keyword.defend', { appId: 'app_2' }),
      ),
    ).toBe(false);
  });
});
