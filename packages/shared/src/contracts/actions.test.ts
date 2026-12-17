import { describe, expect, it } from 'vitest';
import {
  ACTION_ADVISORY_RULES,
  ACTION_CATEGORIES,
  ACTION_DISMISS_REASONS,
  ACTION_EVENT_ACTORS,
  ACTION_EVENT_TYPES,
  ACTION_IMPACT_WEIGHTS,
  ACTION_NOTE_MAX_LENGTH,
  ACTION_OUTCOME_VERDICTS,
  ACTION_TREND_METRICS,
  ACTION_PRIORITIES,
  ACTION_RULE_TITLES,
  ACTION_PRIORITY_BANDS,
  ACTION_RULES,
  ACTION_RULE_CATEGORY,
  ACTION_STATUSES,
  ACTION_UPDATE_STATUSES,
  actionTitle,
  asksPossibleBrand,
  isActionCategory,
  isActionDismissReason,
  isActionEventType,
  isActionPriority,
  isActionRule,
  isActionStatus,
  POSSIBLE_BRAND_BLOCK,
} from './actions';
import type {
  ActionEvidence,
  ActionOpenedPayload,
  ActionPriority,
  ActionStatus,
  ActionSummary,
  KeywordAddUncoveredEvidence,
} from './actions';
import { WEBHOOK_EVENTS } from './changes';

const REJECTED: unknown[] = [
  '',
  null,
  undefined,
  0,
  1,
  {},
  [],
  true,
  'keyword.add',
  'OPEN ',
  'Critical',
];

const bandOf = (impact: number): ActionPriority =>
  impact >= ACTION_PRIORITY_BANDS.critical
    ? 'critical'
    : impact >= ACTION_PRIORITY_BANDS.high
      ? 'high'
      : impact >= ACTION_PRIORITY_BANDS.medium
        ? 'medium'
        : 'low';

const describeEvidence = (evidence: ActionEvidence): string => {
  switch (evidence.rule) {
    case 'keyword.add_uncovered':
      return `opportunity ${evidence.opportunity}`;
    case 'keyword.defend':
      return `entrants ${evidence.entrants.length}`;
    case 'keyword.prune':
      return `saved ${evidence.dailyRequestsSaved}`;
    case 'rank.investigate_drop':
      return `changed ${evidence.changedAt}`;
    case 'serp.hold_volatile':
      return `volatility ${evidence.volatility}`;
    case 'audit.fix_factor':
      return `factor ${evidence.factorId}`;
    case 'reviews.investigate_theme':
      return `theme ${evidence.theme}`;
    case 'market.improve_country':
      return `gap ${evidence.gap}`;
    case 'keyword.push_to_top10':
      return `position ${evidence.latestPosition}`;
    case 'metadata.fix_lint':
      return `${evidence.field} ${evidence.issues.length}`;
    case 'rank.investigate_unexplained_drop':
      return `delta ${evidence.visibilityDelta}`;
    case 'competitor.investigate_overtake':
      return `${evidence.competitorName} ${evidence.keywords.length}`;
    case 'reviews.investigate_rating_decline':
      return `drop ${evidence.drop}`;
    case 'reviews.reply_negative':
      return `unanswered ${evidence.unanswered}`;
    case 'listing.ship_update':
      return `days ${evidence.daysSinceUpdate}`;
    case 'conversion.investigate_drop':
      return `gets ${evidence.getsBefore} to ${evidence.getsAfter}`;
    case 'listing.cpp_underperforms':
      return `${evidence.pageTitle} ${evidence.ratio}`;
    default: {
      const never: never = evidence;
      return never;
    }
  }
};

describe('the conversion rules', () => {
  it('names the two conversion rules as advisory conversion rules', () => {
    expect(ACTION_RULES).toHaveLength(17);
    expect(ACTION_RULES.slice(-2)).toEqual([
      'conversion.investigate_drop',
      'listing.cpp_underperforms',
    ]);
    for (const rule of ACTION_RULES.slice(-2)) {
      expect(ACTION_RULE_CATEGORY[rule]).toBe('conversion');
      expect(ACTION_ADVISORY_RULES).toContain(rule);
    }
  });

  it('measures their outcome by conversion', () => {
    expect(ACTION_TREND_METRICS).toContain('conversion');
  });
});

describe('action vocabularies', () => {
  it('accepts every declared value and rejects everything else', () => {
    expect(ACTION_RULES.every(isActionRule)).toBe(true);
    expect(ACTION_STATUSES.every(isActionStatus)).toBe(true);
    expect(ACTION_PRIORITIES.every(isActionPriority)).toBe(true);
    expect(ACTION_CATEGORIES.every(isActionCategory)).toBe(true);

    for (const value of REJECTED) {
      expect(isActionRule(value)).toBe(false);
      expect(isActionStatus(value)).toBe(false);
      expect(isActionPriority(value)).toBe(false);
      expect(isActionCategory(value)).toBe(false);
    }
  });

  it('maps every rule to exactly one known category', () => {
    expect(Object.keys(ACTION_RULE_CATEGORY).sort()).toEqual(
      [...ACTION_RULES].sort(),
    );
    expect(Object.values(ACTION_RULE_CATEGORY).every(isActionCategory)).toBe(
      true,
    );
  });

  it('keeps advisory rules inside the rule vocabulary', () => {
    expect(ACTION_ADVISORY_RULES.every(isActionRule)).toBe(true);
  });

  it('excludes RESOLVED from user-settable statuses', () => {
    expect(ACTION_UPDATE_STATUSES).not.toContain('RESOLVED');
    expect(ACTION_UPDATE_STATUSES.every(isActionStatus)).toBe(true);
  });

  it('registers action.opened as a webhook event', () => {
    expect(WEBHOOK_EVENTS).toContain('action.opened');
  });
});

describe('impact constants', () => {
  it('sums the weights to exactly one', () => {
    const sum =
      ACTION_IMPACT_WEIGHTS.reach +
      ACTION_IMPACT_WEIGHTS.severity +
      ACTION_IMPACT_WEIGHTS.confidence;

    expect(Math.round(sum * 1e12) / 1e12).toBe(1);
  });

  it('bands each boundary on the documented side', () => {
    expect(bandOf(34)).toBe('low');
    expect(bandOf(35)).toBe('medium');
    expect(bandOf(59)).toBe('medium');
    expect(bandOf(60)).toBe('high');
    expect(bandOf(79)).toBe('high');
    expect(bandOf(80)).toBe('critical');
    expect(bandOf(0)).toBe('low');
    expect(bandOf(100)).toBe('critical');
  });
});

describe('action evidence', () => {
  it('is exhaustive over every rule variant', () => {
    const samples: ActionEvidence[] = [
      {
        rule: 'keyword.add_uncovered',
        opportunity: 66.5,
        traffic: 6.2,
        difficulty: 4.1,
        volume: 62,
        relevance: 80,
        latestPosition: null,
        indexedFields: ['title', 'subtitle', 'keywordField'],
        uncoveredFields: ['title', 'subtitle', 'keywordField'],
        keywordFieldCharsFree: 18,
        scoreProvenance: null,
        placements: [
          { field: 'subtitle', words: 'editor', needs: 7, free: 9, room: true },
        ],
      },
      {
        rule: 'keyword.defend',
        yourPosition: 6,
        previousPosition: 4,
        windowDays: 7,
        observedDays: 6,
        volatility: 12,
        entrants: [
          {
            storeAppId: '123',
            title: 'Rival',
            position: 3,
            appId: null,
            isCompetitor: false,
          },
        ],
        entrantsAtOrAbove: 1,
        volume: 55,
      },
      {
        rule: 'keyword.prune',
        observedDays: 40,
        checkedDays: 40,
        rankedDays: 0,
        bestPosition: null,
        volume: 3,
        traffic: 0.3,
        relevance: 20,
        dailyRequestsSaved: 1,
      },
      {
        rule: 'rank.investigate_drop',
        changedAt: '2026-07-01',
        fields: ['title'],
        visibilityBefore: 42.1,
        visibilityAfter: 31.4,
        visibilityDelta: 10.7,
        windowDays: 14,
        trackedKeywords: 40,
        droppedKeywords: [
          { keywordId: 'k1', text: 'budget planner', from: 4, to: 19 },
        ],
        meanVolatility: 12,
      },
      {
        rule: 'serp.hold_volatile',
        volatility: 61,
        windowDays: 8,
        observedDays: 7,
        yourPosition: 12,
        dampenedRules: ['keyword.defend'],
      },
      {
        rule: 'audit.fix_factor',
        factorId: 'screenshots',
        factorLabel: 'Screenshots',
        score: 3,
        weight: 15,
        overall: 61,
        coveredWeight: 85,
        totalWeight: 100,
        auditDate: '2026-07-29',
        failingChecks: [
          {
            id: 'screenshot-count',
            label: 'Screenshot count',
            status: 'fail',
            score: 2,
          },
        ],
      },
      {
        rule: 'reviews.investigate_theme',
        theme: 'crashes on launch',
        version: '4.2.0',
        previousVersion: '4.1.0',
        mentions: 9,
        previousMentions: 1,
        negativeReviews: 22,
        totalReviews: 61,
        ratingAvgDelta: -0.4,
        sampleReviewIds: ['r1', 'r2'],
      },
      {
        rule: 'market.improve_country',
        country: 'de',
        homeCountry: 'us',
        marketVisibility: 18.2,
        homeVisibility: 44.7,
        gap: 26.5,
        trackedKeywords: 12,
        rankedKeywords: 4,
        observedDays: 12,
        windowDays: 14,
      },
      {
        rule: 'keyword.push_to_top10',
        latestPosition: 12,
        bestPosition: 11,
        daysInBand: 6,
        windowDays: 7,
        volume: 60,
        relevance: 80,
        opportunity: 44,
        coveredFields: ['keywordField'],
        strongFields: ['title', 'subtitle'],
        blockedBy: ['too-long'],
      },
      {
        rule: 'metadata.fix_lint',
        field: 'title',
        chars: 34,
        limit: 30,
        issues: [
          {
            rule: 'over-limit',
            message: 'Exceeds the 30 character limit (34).',
            offendingText: null,
          },
        ],
      },
      {
        rule: 'rank.investigate_unexplained_drop',
        country: 'us',
        visibilityBefore: 40,
        visibilityAfter: 32.5,
        visibilityDelta: 7.5,
        windowDays: 14,
        trackedKeywords: 5,
        droppedKeywords: [],
        meanVolatility: 10,
        lastOwnChangeAt: null,
      },
      {
        rule: 'competitor.investigate_overtake',
        competitorAppId: 'comp_1',
        competitorName: 'Tomato Focus',
        changedAt: '2026-07-24',
        fields: ['title'],
        newTitle: 'Tomato Focus: Habit Tracker',
        newSubtitle: null,
        keywords: [
          {
            keywordId: 'kw_1',
            text: 'habit tracker',
            yourBefore: 6,
            yourAfter: 9,
            theirBefore: 14,
            theirAfter: 4,
            volume: 60,
            mentioned: true,
          },
        ],
      },
      {
        rule: 'reviews.investigate_rating_decline',
        recentAverage: 3.6,
        baselineAverage: 4.4,
        drop: 0.8,
        recentReviews: 8,
        baselineReviews: 6,
        recentDays: 14,
        baselineDays: 21,
        latestVersion: '4.2.0',
        negativeShare: 0.25,
        sampleReviewIds: ['rev_1'],
      },
      {
        rule: 'reviews.reply_negative',
        unanswered: 3,
        checked: 4,
        negative: 4,
        windowDays: 14,
        oldestUnansweredAt: '2026-07-20T00:00:00.000Z',
        replyRate: 0.25,
        sampleReviewIds: ['rev_1'],
      },
      {
        rule: 'listing.ship_update',
        storeUpdatedAt: '2026-03-10T00:00:00.000Z',
        daysSinceUpdate: 142,
        version: '3.1.0',
        competitorMedianDays: 25,
        competitorsCompared: 3,
      },
      {
        rule: 'conversion.investigate_drop',
        country: 'us',
        windowDays: 7,
        baselineDays: 14,
        completeThrough: '2026-10-13',
        pageViewsBefore: 1400,
        pageViewsAfter: 1380,
        getsBefore: 420,
        getsAfter: 140,
        conversionBefore: 0.03,
        conversionAfter: 0.01,
      },
      {
        rule: 'listing.cpp_underperforms',
        country: 'us',
        pageTitle: 'Summer sale',
        windowDays: 14,
        pageUniqueImpressions: 500,
        pageConversion: 0.02,
        defaultConversion: 0.04,
        ratio: 0.5,
      },
    ];

    expect(samples.map((evidence) => evidence.rule).sort()).toEqual(
      [...ACTION_RULES].sort(),
    );
    expect(samples.map(describeEvidence)).toEqual([
      'opportunity 66.5',
      'entrants 1',
      'saved 1',
      'changed 2026-07-01',
      'volatility 61',
      'factor screenshots',
      'theme crashes on launch',
      'gap 26.5',
      'position 12',
      'title 1',
      'delta 7.5',
      'Tomato Focus 1',
      'drop 0.8',
      'unanswered 3',
      'days 142',
      'gets 420 to 140',
      'Summer sale 0.5',
    ]);
  });

  it('carries a nullable link on the alert payload', () => {
    const payload: ActionOpenedPayload = {
      event: 'action.opened',
      occurredAt: '2026-07-30T03:10:00.000Z',
      app: { id: 'a1', name: 'Budget', store: 'APP_STORE', country: 'us' },
      action: {
        id: 'act1',
        rule: 'keyword.add_uncovered',
        category: 'metadata',
        priority: 'high',
        impact: 71,
        firstSeenAt: '2026-07-30T03:10:00.000Z',
        reopened: false,
      },
      keyword: { id: 'k1', text: 'budget planner' },
      evidence: {
        rule: 'keyword.add_uncovered',
        opportunity: 66.5,
        traffic: null,
        difficulty: null,
        volume: 62,
        relevance: 80,
        latestPosition: null,
        indexedFields: ['title'],
        uncoveredFields: ['title'],
        keywordFieldCharsFree: null,
        scoreProvenance: null,
      },
      link: null,
    };

    expect(payload.link).toBeNull();
    expect(ACTION_RULE_CATEGORY[payload.action.rule]).toBe(
      payload.action.category,
    );
  });
});

describe('action events', () => {
  it('lists each event type and actor once', () => {
    expect(new Set(ACTION_EVENT_TYPES).size).toBe(ACTION_EVENT_TYPES.length);
    expect(new Set(ACTION_EVENT_ACTORS).size).toBe(ACTION_EVENT_ACTORS.length);
    expect(ACTION_EVENT_TYPES.every(isActionEventType)).toBe(true);
    expect(REJECTED.some(isActionEventType)).toBe(false);
  });
});

describe('isActionDismissReason', () => {
  it('accepts the three reasons and nothing else', () => {
    for (const reason of ACTION_DISMISS_REASONS) {
      expect(isActionDismissReason(reason)).toBe(true);
    }
    for (const value of [...REJECTED, 'NOT_RELEVANT', 'other']) {
      expect(isActionDismissReason(value)).toBe(false);
    }
  });
});

describe('ActionSummary.byStatus', () => {
  it('is keyed by every action status', () => {
    const byStatus: ActionSummary['byStatus'] = {
      OPEN: 1,
      SNOOZED: 0,
      DONE: 0,
      DISMISSED: 0,
      RESOLVED: 0,
    };

    expect(Object.keys(byStatus).sort()).toEqual([...ACTION_STATUSES].sort());
    expect(
      ACTION_STATUSES.every((status: ActionStatus) => status in byStatus),
    ).toBe(true);
  });
});

describe('action detail vocabularies', () => {
  it('lists each trend metric and outcome verdict once', () => {
    expect(new Set(ACTION_TREND_METRICS).size).toBe(
      ACTION_TREND_METRICS.length,
    );
    expect(new Set(ACTION_OUTCOME_VERDICTS).size).toBe(
      ACTION_OUTCOME_VERDICTS.length,
    );
  });
});

describe('the action update contract', () => {
  it('limits a note to 500 characters', () => {
    expect(ACTION_NOTE_MAX_LENGTH).toBe(500);
  });

  it('lists the four statuses an update may set', () => {
    expect([...ACTION_UPDATE_STATUSES]).toEqual([
      'OPEN',
      'SNOOZED',
      'DONE',
      'DISMISSED',
    ]);
  });
});

describe('asksPossibleBrand', () => {
  const evidence: KeywordAddUncoveredEvidence = {
    rule: 'keyword.add_uncovered',
    opportunity: 60,
    traffic: null,
    difficulty: null,
    volume: 40,
    relevance: 80,
    latestPosition: null,
    indexedFields: [],
    uncoveredFields: [],
    keywordFieldCharsFree: null,
    scoreProvenance: null,
  };

  it('reads the possible brand question from the evidence', () => {
    expect(
      asksPossibleBrand({ ...evidence, blockedBy: [POSSIBLE_BRAND_BLOCK] }),
    ).toBe(true);
  });

  it('titles the question instead of the advice', () => {
    const { rule } = evidence;

    expect(
      actionTitle(rule, { ...evidence, blockedBy: [POSSIBLE_BRAND_BLOCK] }),
    ).toBe("Check whether a keyword is another app's name");
    expect(actionTitle(rule, evidence)).toBe(ACTION_RULE_TITLES[rule]);
    expect(actionTitle(rule, null)).toBe(ACTION_RULE_TITLES[rule]);
  });

  it('answers no for any other evidence', () => {
    expect(asksPossibleBrand({ ...evidence, blockedBy: ['too-long'] })).toBe(
      false,
    );
    expect(asksPossibleBrand(evidence)).toBe(false);
    expect(asksPossibleBrand(null)).toBe(false);
  });
});

describe('ACTION_RULE_TITLES', () => {
  it('titles every rule in its order', () => {
    expect(Object.keys(ACTION_RULE_TITLES)).toEqual([...ACTION_RULES]);
  });

  it('writes no dash punctuation in a title', () => {
    expect(
      Object.values(ACTION_RULE_TITLES).filter((title) => /[—–]/.test(title)),
    ).toEqual([]);
  });
});
