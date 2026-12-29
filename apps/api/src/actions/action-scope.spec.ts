import type { ActionRule, KeywordCoverageRow } from '@asobeast/shared';
import type { ActionContextApp } from './action-context';
import {
  cannotConfirm,
  cannotJudge,
  eventAgedOut,
  KEYWORD_RULES,
  ScopedSubject,
  subjectRemoved,
} from './action-scope';
import { NO_EVENT_FACTS } from './action-event-facts';
import {
  ANCHOR_MAX_DAYS,
  KEYWORD_ANCHOR_MAX_DAYS,
  RANK_ANCHOR_MAX_DAYS,
} from './action-anchors';
import { LISTING_LOSS_RULES } from './listing-loss';
import { OVERTAKE_WINDOW_DAYS } from './rules/competitor-investigate-overtake';
import { REGRESSION_WINDOW_DAYS } from './rules/rank-investigate-drop';
import { DEFEND_WINDOW_DAYS } from './rules/keyword-defend';
import { dateDaysAgo, windowStart } from './rules/window';
import {
  actionContext,
  contextApp,
  marketEntry,
  trackedKeyword,
} from './rules/rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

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
        NOW,
      ),
    ).toBe(true);
  });

  describe('a store search change', () => {
    const changedOn = (date: string) =>
      actionContext(
        [
          contextApp({
            trackedKeywords: [trackedKeyword({ keywordId: 'kw_1' })],
          }),
        ],
        {
          searchRevisionChanges: new Map([
            ['APP_STORE', [new Date(`${date}T00:00:00Z`)]],
          ]),
        },
      );
    const today = windowStart(NOW, 1);

    it('judges a defend row of a keyword the app no longer tracks', () => {
      expect(
        cannotJudge(
          changedOn(today),
          subject('keyword.defend', { keywordId: 'kw_gone' }),
          NOW,
        ),
      ).toBe(false);
    });

    it('judges an overtake row of a competitor no longer tracked', () => {
      expect(
        cannotJudge(
          changedOn(today),
          subject('competitor.investigate_overtake', {
            keywordId: null,
            facts: { ...NO_EVENT_FACTS, competitorAppId: 'comp_gone' },
          }),
          NOW,
        ),
      ).toBe(false);
    });

    it('judges a drop row whose change left its window', () => {
      expect(
        cannotJudge(
          changedOn(today),
          subject('rank.investigate_drop', {
            keywordId: null,
            facts: {
              ...NO_EVENT_FACTS,
              changedAt: dateDaysAgo(NOW, REGRESSION_WINDOW_DAYS),
            },
          }),
          NOW,
        ),
      ).toBe(false);
    });

    it('holds a defend row with a change inside its window', () => {
      expect(
        cannotJudge(
          changedOn(windowStart(NOW, DEFEND_WINDOW_DAYS)),
          subject('keyword.defend'),
          NOW,
        ),
      ).toBe(true);
    });

    it('judges a defend row with the change a day before its window', () => {
      expect(
        cannotJudge(
          changedOn(dateDaysAgo(NOW, DEFEND_WINDOW_DAYS)),
          subject('keyword.defend'),
          NOW,
        ),
      ).toBe(false);
    });

    it('judges an add row whatever the search did', () => {
      expect(
        cannotJudge(
          changedOn(windowStart(NOW, 1)),
          subject('keyword.add_uncovered'),
          NOW,
        ),
      ).toBe(false);
    });
  });

  it('holds a lint action of a delisted app', () => {
    expect(
      cannotJudge(
        contextOf({ delisted: true }),
        subject('metadata.fix_lint'),
        NOW,
      ),
    ).toBe(true);
  });

  it('holds a lint action only in the market the store stopped listing', () => {
    const unlisted = contextOf({
      unlistedMarkets: new Set(['de']),
      marketMetadata: [marketEntry('de')],
    });

    expect(
      cannotJudge(
        unlisted,
        subject('metadata.fix_lint', { country: 'de', keywordId: null }),
        NOW,
      ),
    ).toBe(true);
    expect(
      cannotJudge(
        unlisted,
        subject('metadata.fix_lint', { country: 'us', keywordId: null }),
        NOW,
      ),
    ).toBe(false);
  });

  describe('a subtitle the capture could not read', () => {
    const notRead = {
      field: 'subtitle' as const,
      covered: false,
      unread: true,
    };
    const row = (
      fields: KeywordCoverageRow['fields'],
      overrides: Partial<KeywordCoverageRow> = {},
    ): KeywordCoverageRow => ({
      keywordId: 'kw_1',
      text: 'photo editor',
      bucket: null,
      uncovered: false,
      fields,
      ...overrides,
    });
    const unreadIn = (
      country: string,
      coverage: KeywordCoverageRow[],
      overrides: Partial<ActionContextApp> = {},
    ) =>
      contextOf({
        trackedKeywords: [trackedKeyword({ keywordId: 'kw_1', country })],
        ...(country === 'us'
          ? { coverage, subtitleUnread: true }
          : {
              marketMetadata: [
                marketEntry(country, { coverage, subtitleUnread: true }),
              ],
            }),
        ...overrides,
      });
    const unknown = [row([{ field: 'title', covered: false }, notRead])];

    it.each(['keyword.add_uncovered', 'keyword.push_to_top10'] as const)(
      'holds %s of a keyword the unread subtitle could hold',
      (rule) => {
        expect(cannotJudge(unreadIn('us', unknown), subject(rule), NOW)).toBe(
          true,
        );
      },
    );

    it('holds an add action of a localized market whose subtitle was not read', () => {
      expect(
        cannotJudge(
          unreadIn('gb', unknown),
          subject('keyword.add_uncovered', { country: 'gb' }),
          NOW,
        ),
      ).toBe(true);
    });

    it('holds a push action covered only by the keyword field', () => {
      const weak = [
        row([
          { field: 'title', covered: false },
          notRead,
          { field: 'keywordField', covered: true },
        ]),
      ];

      expect(
        cannotJudge(
          unreadIn('us', weak),
          subject('keyword.push_to_top10'),
          NOW,
        ),
      ).toBe(true);
      expect(
        cannotJudge(
          unreadIn('us', weak),
          subject('keyword.add_uncovered'),
          NOW,
        ),
      ).toBe(false);
    });

    it.each(['keyword.add_uncovered', 'keyword.push_to_top10'] as const)(
      'judges %s of a keyword the title covers',
      (rule) => {
        const titled = [row([{ field: 'title', covered: true }, notRead])];

        expect(cannotJudge(unreadIn('us', titled), subject(rule), NOW)).toBe(
          false,
        );
      },
    );

    it('judges an add action of a keyword whose words are split', () => {
      const split = [
        row([{ field: 'title', covered: false }, notRead], {
          wordsSplit: true,
        }),
      ];

      expect(
        cannotJudge(
          unreadIn('us', split),
          subject('keyword.add_uncovered'),
          NOW,
        ),
      ).toBe(false);
    });

    it('judges a keyword action of a keyword without a coverage row', () => {
      expect(
        cannotJudge(unreadIn('us', []), subject('keyword.add_uncovered'), NOW),
      ).toBe(false);
    });

    it.each(['subtitle', 'keywordField', null])(
      'holds a %s lint action of the market whose subtitle was not read',
      (lintField) => {
        const context = unreadIn('gb', []);
        const lint = (country: string) =>
          subject('metadata.fix_lint', { country, keywordId: null, lintField });

        expect(cannotJudge(context, lint('gb'), NOW)).toBe(true);
        expect(cannotJudge(context, lint('us'), NOW)).toBe(false);
      },
    );

    it.each(['title', 'description'])(
      'judges a %s lint action, which never reads the subtitle',
      (lintField) => {
        expect(
          cannotJudge(
            unreadIn('gb', []),
            subject('metadata.fix_lint', {
              country: 'gb',
              keywordId: null,
              lintField,
            }),
            NOW,
          ),
        ).toBe(false);
      },
    );

    it('never holds a rule that does not read the listing', () => {
      expect(
        cannotJudge(unreadIn('us', unknown), subject('keyword.defend'), NOW),
      ).toBe(false);
    });

    it('judges the same rows once the subtitle reads again', () => {
      const read = unreadIn('us', [row([{ field: 'title', covered: false }])], {
        subtitleUnread: false,
      });

      expect(cannotJudge(read, subject('keyword.add_uncovered'), NOW)).toBe(
        false,
      );
      expect(
        cannotJudge(
          read,
          subject('metadata.fix_lint', { keywordId: null }),
          NOW,
        ),
      ).toBe(false);
    });
  });

  it.each([...KEYWORD_RULES])('judges %s of an active keyword', (rule) => {
    expect(cannotJudge(withKeyword(true), subject(rule), NOW)).toBe(false);
  });

  it.each(JUDGED_KEYWORD_RULES)('holds %s of a paused keyword', (rule) => {
    expect(cannotJudge(withKeyword(false), subject(rule), NOW)).toBe(true);
  });

  it('judges a prune action of a paused keyword', () => {
    expect(cannotJudge(withKeyword(false), subject('keyword.prune'), NOW)).toBe(
      false,
    );
  });

  it('never holds a rule outside the keyword rules for a paused keyword', () => {
    expect(
      cannotJudge(
        withKeyword(false),
        subject('rank.investigate_unexplained_drop'),
        NOW,
      ),
    ).toBe(false);
  });

  it.each([
    'keyword.add_uncovered',
    'keyword.push_to_top10',
    'metadata.fix_lint',
  ] as const)('holds %s of a market the run did not audit', (rule) => {
    const de = subject(rule, { country: 'de', keywordId: null });
    const trackedKeywords = [
      trackedKeyword({ country: 'de', keywordId: 'kw_9' }),
    ];

    expect(cannotJudge(contextOf({ trackedKeywords }), de, NOW)).toBe(true);
    expect(
      cannotJudge(
        contextOf({ trackedKeywords, marketMetadata: [marketEntry('de')] }),
        de,
        NOW,
      ),
    ).toBe(false);
    expect(
      cannotJudge(
        contextOf({ trackedKeywords }),
        { ...de, country: 'us' },
        NOW,
      ),
    ).toBe(false);
  });

  it.each([
    ['with no keyword', []],
    [
      'whose only keywords are paused',
      [trackedKeyword({ country: 'de', keywordId: 'kw_9', active: false })],
    ],
  ])('reads a lint row of a market %s as removed', (_name, trackedKeywords) => {
    const context = contextOf({ trackedKeywords });
    const de = subject('metadata.fix_lint', { country: 'de', keywordId: null });

    expect(cannotJudge(context, de, NOW)).toBe(false);
    expect(subjectRemoved(context, de)).toBe(true);
    expect(cannotConfirm(context, de, NOW)).toBe(true);
  });

  it('never reads a home lint row as removed', () => {
    expect(
      subjectRemoved(
        contextOf({ trackedKeywords: [] }),
        subject('metadata.fix_lint', { keywordId: null }),
      ),
    ).toBe(false);
  });

  it("keeps holding listing advice of a paused keyword's market", () => {
    const context = contextOf({
      trackedKeywords: [
        trackedKeyword({ country: 'de', keywordId: 'kw_9', active: false }),
      ],
    });
    const de = subject('keyword.add_uncovered', {
      country: 'de',
      keywordId: 'kw_9',
    });

    expect(cannotJudge(context, de, NOW)).toBe(true);
    expect(subjectRemoved(context, de)).toBe(false);
  });

  it('judges a listing action of a deleted keyword in a market no longer read', () => {
    expect(
      cannotJudge(
        contextOf(),
        subject('keyword.add_uncovered', { country: 'de' }),
        NOW,
      ),
    ).toBe(false);
  });

  it('judges a defend action of a market without a listing entry', () => {
    expect(
      cannotJudge(
        contextOf(),
        subject('keyword.defend', { country: 'de', keywordId: null }),
        NOW,
      ),
    ).toBe(false);
  });

  it('judges nothing of an app the run did not load', () => {
    expect(
      cannotJudge(
        withKeyword(false),
        subject('keyword.defend', { appId: 'app_2' }),
        NOW,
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
      facts: { ...NO_EVENT_FACTS, competitorAppId: 'cmp_1' },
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

describe('eventAgedOut', () => {
  const dated = (rule: ActionRule, changedAt: string) =>
    subject(rule, {
      keywordId: null,
      facts: { ...NO_EVENT_FACTS, changedAt },
    });
  const themed = (version: string | null) =>
    subject('reviews.investigate_theme', {
      keywordId: null,
      facts: { ...NO_EVENT_FACTS, version },
    });

  it.each([
    ['rank.investigate_drop', REGRESSION_WINDOW_DAYS],
    ['competitor.investigate_overtake', OVERTAKE_WINDOW_DAYS],
  ] as const)(
    'ages out %s once its change leaves its window',
    (rule, windowDays) => {
      const changedOn = (days: number) => dated(rule, dateDaysAgo(NOW, days));
      expect(eventAgedOut(contextOf(), changedOn(windowDays), NOW)).toBe(true);
      expect(eventAgedOut(contextOf(), changedOn(windowDays - 1), NOW)).toBe(
        false,
      );
      expect(eventAgedOut(contextOf(), dated(rule, '2026-07-30'), NOW)).toBe(
        false,
      );
    },
  );

  it.each([
    ['an older version', '2.0', '2.1', true],
    ['the same version', '2.0', '2.0', false],
    ['an app without a version', '2.0', null, true],
    ['a theme without a version', null, '2.1', false],
  ])('reads a theme of %s', (_name, version, latestVersion, expected) => {
    expect(
      eventAgedOut(contextOf({ latestVersion }), themed(version), NOW),
    ).toBe(expected);
  });

  it('never ages out another rule, a row without facts or an unloaded app', () => {
    expect(
      eventAgedOut(contextOf(), dated('keyword.defend', '2026-07-01'), NOW),
    ).toBe(false);
    expect(
      eventAgedOut(
        contextOf(),
        subject('rank.investigate_drop', { keywordId: null }),
        NOW,
      ),
    ).toBe(false);
    expect(
      eventAgedOut(
        contextOf(),
        { ...dated('rank.investigate_drop', '2026-07-01'), appId: 'app_2' },
        NOW,
      ),
    ).toBe(false);
  });

  it('cannot confirm a removed subject or an aged out event', () => {
    expect(cannotConfirm(contextOf(), subject('keyword.defend'), NOW)).toBe(
      true,
    );
    expect(
      cannotConfirm(
        contextOf(),
        dated('rank.investigate_drop', '2026-07-01'),
        NOW,
      ),
    ).toBe(true);
    expect(
      cannotConfirm(
        contextOf(),
        dated('rank.investigate_drop', '2026-07-20'),
        NOW,
      ),
    ).toBe(false);
  });
});

it('confirms a done action only when its problem is shown to be gone', () => {
  const rankedAt = (position: number) =>
    contextOf({
      trackedKeywords: [trackedKeyword({ keywordId: 'kw_1' })],
      rankingDaysByKeyword: new Map([
        ['kw_1', [{ date: dateDaysAgo(NOW, 0), position, depth: 200 }]],
      ]),
    });
  const push = subject('keyword.push_to_top10');

  expect(cannotConfirm(rankedAt(8), push, NOW)).toBe(false);
  expect(cannotConfirm(rankedAt(45), push, NOW)).toBe(true);
});

describe('a done drop whose anchor ran out', () => {
  const anchoredSince = (days: number, evidence: unknown = {}) =>
    contextOf({
      anchors: new Map([
        ['fp_drop', { since: dateDaysAgo(NOW, days), evidence }],
      ]),
    });
  const drop = subject('rank.investigate_unexplained_drop', {
    keywordId: null,
    fingerprint: 'fp_drop',
  });

  it('never confirms a done drop whose anchor ran out', () => {
    expect(
      cannotConfirm(anchoredSince(RANK_ANCHOR_MAX_DAYS + 1), drop, NOW),
    ).toBe(true);
    expect(cannotConfirm(anchoredSince(10), drop, NOW)).toBe(false);
  });

  it.each([
    { visibilityDelta: 4.9, days: KEYWORD_ANCHOR_MAX_DAYS, unproven: false },
    { visibilityDelta: 4.9, days: KEYWORD_ANCHOR_MAX_DAYS + 1, unproven: true },
    { visibilityDelta: 5, days: KEYWORD_ANCHOR_MAX_DAYS + 1, unproven: false },
  ])(
    'reads the limit of a $visibilityDelta point fall on day $days',
    ({ visibilityDelta, days, unproven }) => {
      expect(
        cannotConfirm(anchoredSince(days, { visibilityDelta }), drop, NOW),
      ).toBe(unproven);
    },
  );

  it('reads the limit of each anchored rule', () => {
    const conversion = {
      ...drop,
      rule: 'conversion.investigate_drop' as const,
    };

    expect(cannotConfirm(anchoredSince(ANCHOR_MAX_DAYS), conversion, NOW)).toBe(
      false,
    );
    expect(
      cannotConfirm(anchoredSince(ANCHOR_MAX_DAYS + 1), conversion, NOW),
    ).toBe(true);
  });

  it('confirms a row it holds no anchor for', () => {
    expect(
      cannotConfirm(anchoredSince(60), { ...drop, fingerprint: 'other' }, NOW),
    ).toBe(false);
  });
});
