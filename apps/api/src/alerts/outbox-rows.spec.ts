import type { ActionOpenedPayload } from '@asobeast/shared';
import {
  MetadataChangedPayload,
  RANK_DEPTH,
  RankDroppedPayload,
  RankFirstPayload,
  RankImprovedPayload,
  RankMilestonePayload,
  RankOvertakenPayload,
  ReviewNegativePayload,
  ReviewNewPayload,
  SerpEntrantPayload,
} from '@asobeast/shared';
import {
  chartEntered,
  chartLeft,
  chartMilestone,
  productivityChart,
} from './chart-events.fixture';
import {
  appDelisted,
  appUnlistedMarket,
  funnelSpike,
  ratingDropped,
  ratingSpike,
  reviewSpike,
} from './listing-events.fixture';
import { CONFIRMED_KEY_PREFIXES, outboxRows } from './outbox-rows';

const milestone: RankMilestonePayload = {
  event: 'rank.milestone',
  occurredAt: '2026-07-22T10:00:00.000Z',
  app: { id: 'app1', name: 'App One' },
  keyword: { id: 'kw1', text: 'game', store: 'APP_STORE', country: 'us' },
  tier: 10,
  direction: 'entered',
  from: 14,
  to: 8,
  fromDepth: RANK_DEPTH,
  toDepth: RANK_DEPTH,
};

const firstRanking: RankFirstPayload = {
  event: 'rank.first',
  occurredAt: milestone.occurredAt,
  app: milestone.app,
  keyword: milestone.keyword,
  position: 37,
  depth: RANK_DEPTH,
};

const overtake: RankOvertakenPayload = {
  event: 'rank.overtaken',
  occurredAt: milestone.occurredAt,
  app: milestone.app,
  keyword: milestone.keyword,
  competitor: { id: 'c1', name: 'Rival', from: 9, to: 4 },
  from: 5,
  to: 6,
  fromDepth: RANK_DEPTH,
  toDepth: RANK_DEPTH,
};

const actionOpened: ActionOpenedPayload = {
  event: 'action.opened',
  occurredAt: '2026-07-30T03:10:00.000Z',
  app: { id: 'a', name: 'Alpha', store: 'APP_STORE', country: 'us' },
  action: {
    id: 'act_1',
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
    indexedFields: ['title', 'subtitle', 'keywordField'],
    uncoveredFields: ['title', 'subtitle', 'keywordField'],
    keywordFieldCharsFree: 18,
    scoreProvenance: null,
  },
  link: null,
};

describe('outboxRows', () => {
  it('splits a multi-field metadata change into one row per field', () => {
    const payload: MetadataChangedPayload = {
      event: 'metadata.changed',
      occurredAt: '2026-07-22T10:00:00.000Z',
      app: { id: 'app1', name: 'App One', isCompetitor: false },
      changes: [
        { field: 'title', before: 'a', after: 'b' },
        { field: 'subtitle', before: 'c', after: 'd' },
      ],
    };

    const rows = outboxRows(payload);

    expect(rows).toHaveLength(2);
    expect(rows[0].dedupeKey).toBe('change:app1:title:2026-07-22');
    expect(rows[1].dedupeKey).toBe('change:app1:subtitle:2026-07-22');
    expect((rows[0].payload as MetadataChangedPayload).changes).toHaveLength(1);
    expect(rows[0].appId).toBe('app1');
  });

  it('keys a rank alert by app, keyword and day', () => {
    const payload: RankDroppedPayload = {
      event: 'rank.dropped',
      occurredAt: '2026-07-22T10:00:00.000Z',
      app: { id: 'app1', name: 'App One' },
      keyword: { id: 'kw1', text: 'game' },
      from: 3,
      to: 12,
      fromDepth: RANK_DEPTH,
      toDepth: RANK_DEPTH,
      threshold: 5,
    };

    const [row] = outboxRows(payload);

    expect(row.dedupeKey).toBe('rank:app1:kw1:2026-07-22');
    expect(row.appId).toBe('app1');
  });

  it('keys a serp entrant by keyword and its date, with no app', () => {
    const payload: SerpEntrantPayload = {
      event: 'serp.entrant',
      occurredAt: '2026-07-22T10:00:00.000Z',
      keyword: { id: 'kw1', text: 'game' },
      date: '2026-07-22',
      entrants: [],
    };

    const [row] = outboxRows(payload);

    expect(row.dedupeKey).toBe('entrant:kw1:2026-07-22');
    expect(row.appId).toBeNull();
  });

  it('fingerprints a review so distinct reviews do not collide', () => {
    const base: ReviewNegativePayload = {
      event: 'review.negative',
      occurredAt: '2026-07-22T10:00:00.000Z',
      app: { id: 'app1', name: 'App One' },
      review: {
        score: 1,
        title: 'Bad',
        text: 'crashes',
        version: '1.0',
        reviewedAt: '2026-07-22T09:00:00.000Z',
      },
    };
    const other: ReviewNegativePayload = {
      ...base,
      review: { ...base.review, text: 'freezes' },
    };

    expect(outboxRows(base)[0].dedupeKey).not.toBe(
      outboxRows(other)[0].dedupeKey,
    );
    expect(outboxRows(base)[0].dedupeKey).toBe(outboxRows(base)[0].dedupeKey);
  });
});

describe('outboxRows for review.new', () => {
  const negative: ReviewNegativePayload = {
    event: 'review.negative',
    occurredAt: '2026-07-22T10:00:00.000Z',
    app: { id: 'app1', name: 'App One' },
    review: {
      score: 1,
      title: 'Bad',
      text: 'crashes',
      version: '1.0',
      reviewedAt: '2026-07-22T09:00:00.000Z',
    },
  };
  const fresh: ReviewNewPayload = {
    ...negative,
    event: 'review.new',
    review: { ...negative.review, author: 'Sam' },
  };

  it('collects a new review under its own key beside the negative one', () => {
    const rows = outboxRows(fresh);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      event: 'review.new',
      appId: 'app1',
      payload: fresh,
    });
    expect(rows[0].dedupeKey).toMatch(/^review\.new:app1:/);
    expect(rows[0].dedupeKey).not.toBe(outboxRows(negative)[0].dedupeKey);
    expect(outboxRows(negative)[0].dedupeKey).toMatch(/^review:app1:/);
  });
});

describe('outboxRows for action.opened', () => {
  it('dedupes on the action identity, not on its magnitudes', () => {
    const rows = outboxRows(actionOpened);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      event: 'action.opened',
      appId: 'a',
      dedupeKey: 'action.opened~act_1',
    });
  });

  it('gives a reopened action its own key for the day it reopened', () => {
    const reopened = {
      ...actionOpened,
      occurredAt: '2026-09-28T03:10:00.000Z',
      action: { ...actionOpened.action, reopened: true, impact: 90 },
    };

    expect(outboxRows(reopened)[0].dedupeKey).toBe(
      'action.opened~act_1~2026-09-28',
    );
    expect(outboxRows(reopened)[0].dedupeKey).not.toBe(
      outboxRows(actionOpened)[0].dedupeKey,
    );
  });

  it('merges two reopen notifications on the same day', () => {
    const morning = {
      ...actionOpened,
      occurredAt: '2026-09-28T03:10:00.000Z',
      action: { ...actionOpened.action, reopened: true },
    };
    const evening = {
      ...morning,
      occurredAt: '2026-09-28T21:00:00.000Z',
      action: { ...morning.action, impact: 90 },
    };

    expect(outboxRows(evening)[0].dedupeKey).toBe(
      outboxRows(morning)[0].dedupeKey,
    );
  });
});

describe('outboxRows for the rank milestone events', () => {
  it('keys a milestone on the owned app, keyword and day', () => {
    expect(outboxRows(milestone)).toEqual([
      {
        event: 'rank.milestone',
        appId: 'app1',
        keywordId: 'kw1',
        dedupeKey: 'milestone:app1:kw1:2026-07-22',
        payload: milestone,
      },
    ]);
  });

  it('keys a first ranking on the owned app, keyword and day', () => {
    expect(outboxRows(firstRanking)).toEqual([
      {
        event: 'rank.first',
        appId: 'app1',
        keywordId: 'kw1',
        dedupeKey: 'first:app1:kw1:2026-07-22',
        payload: firstRanking,
      },
    ]);
  });

  it('keys an overtake on each competitor', () => {
    const second: RankOvertakenPayload = {
      ...overtake,
      competitor: { ...overtake.competitor, id: 'c2' },
    };

    expect(
      [overtake, second].flatMap(outboxRows).map((row) => row.dedupeKey),
    ).toEqual([
      'overtaken:app1:kw1:c1:2026-07-22',
      'overtaken:app1:kw1:c2:2026-07-22',
    ]);
  });

  it('never shares a key with the rank alert of the same move', () => {
    const improved: RankImprovedPayload = {
      event: 'rank.improved',
      occurredAt: milestone.occurredAt,
      app: milestone.app,
      keyword: milestone.keyword,
      from: 14,
      to: 8,
      fromDepth: RANK_DEPTH,
      toDepth: RANK_DEPTH,
      threshold: 5,
    };

    const [milestoneRow] = outboxRows(milestone);
    const [improvedRow] = outboxRows(improved);

    expect(milestoneRow.dedupeKey).not.toBe(improvedRow.dedupeKey);
  });
});

describe('outboxRows for confirmed drops', () => {
  const dropped: RankDroppedPayload = {
    event: 'rank.dropped',
    occurredAt: milestone.occurredAt,
    app: milestone.app,
    keyword: milestone.keyword,
    from: 9,
    to: 15,
    fromDepth: RANK_DEPTH,
    toDepth: RANK_DEPTH,
    threshold: 5,
  };
  const improved: RankImprovedPayload = {
    event: 'rank.improved',
    occurredAt: milestone.occurredAt,
    app: milestone.app,
    keyword: milestone.keyword,
    from: 15,
    to: 9,
    fromDepth: RANK_DEPTH,
    toDepth: RANK_DEPTH,
    threshold: 5,
  };
  const keyOf = (payload: Parameters<typeof outboxRows>[0]): string =>
    outboxRows(payload)[0].dedupeKey;

  it('gives a confirmed drop its own key', () => {
    expect(keyOf({ ...dropped, confirmed: true })).toBe(
      'rank.confirmed:app1:kw1:2026-07-22',
    );
  });

  it('keeps the key of an unmarked drop and an undoing improvement', () => {
    expect(keyOf(dropped)).toBe('rank:app1:kw1:2026-07-22');
    expect(keyOf({ ...improved, undoesDrop: true })).toBe(
      'rank:app1:kw1:2026-07-22',
    );
  });

  it('gives a confirmed milestone its own key', () => {
    expect(
      keyOf({
        ...milestone,
        direction: 'left',
        from: 9,
        to: 12,
        confirmed: true,
      }),
    ).toBe('milestone.confirmed:app1:kw1:2026-07-22');
  });

  it('keeps the key of an unmarked or undoing milestone', () => {
    expect(keyOf(milestone)).toBe('milestone:app1:kw1:2026-07-22');
    expect(keyOf({ ...milestone, undoesDrop: true })).toBe(
      'milestone:app1:kw1:2026-07-22',
    );
  });

  it('never merges the ordinary and the confirmed event of one check', () => {
    expect(keyOf(dropped)).not.toBe(keyOf({ ...dropped, confirmed: true }));
    expect(keyOf({ ...milestone, direction: 'left' })).not.toBe(
      keyOf({ ...milestone, direction: 'left', confirmed: true }),
    );
  });
});

describe('outboxRows for the chart events', () => {
  it('keys a chart entry on the app, chart and capture day', () => {
    expect(outboxRows(chartEntered())).toEqual([
      {
        event: 'chart.entered',
        appId: 'a',
        keywordId: null,
        dedupeKey: 'chart:a:free:6007:2026-07-22',
        payload: chartEntered(),
      },
    ]);
  });

  it('gives an entry and an exit of one chart on one day the same slot', () => {
    expect(outboxRows(chartLeft())[0].dedupeKey).toBe(
      outboxRows(chartEntered())[0].dedupeKey,
    );
  });

  it('keys a chart milestone apart from the entry of the same move', () => {
    const milestone = chartMilestone({ from: null, to: 7 });
    const rows = [...outboxRows(chartEntered()), ...outboxRows(milestone)];

    expect(outboxRows(milestone)[0].dedupeKey).toBe(
      'chart-milestone:a:free:6007:2026-07-22',
    );
    expect(new Set(rows.map((row) => row.dedupeKey)).size).toBe(2);
  });

  it.each([
    ['another chart kind', { ...productivityChart, collection: 'grossing' }],
    ['another category', { ...productivityChart, genre: 'overall' }],
  ] as const)('keys %s apart', (_case, chart) => {
    expect(outboxRows(chartEntered({ chart }))[0].dedupeKey).not.toBe(
      outboxRows(chartEntered())[0].dedupeKey,
    );
  });
});

describe('outboxRows for the rating and review events', () => {
  it('keys a rating drop by app and the day of its newest snapshot', () => {
    const payload = ratingDropped();

    expect(outboxRows(payload)).toEqual([
      {
        event: 'rating.dropped',
        appId: 'a',
        keywordId: null,
        dedupeKey: 'rating.dropped:a:2026-11-03:2',
        payload,
      },
    ]);
  });

  it('keys a review spike by app and its day', () => {
    const payload = reviewSpike();

    expect(outboxRows(payload)).toEqual([
      {
        event: 'review.spike',
        appId: 'a',
        keywordId: null,
        dedupeKey: 'review.spike:a:2026-11-02',
        payload,
      },
    ]);
  });

  it('keys a funnel spike by its event, app and day', () => {
    const payload = funnelSpike({
      app: { id: 'app_1', name: 'My App', store: 'APP_STORE' },
      date: '2026-11-30',
    });

    expect(outboxRows(payload)).toEqual([
      {
        event: 'funnel.browse_spike',
        appId: 'app_1',
        keywordId: null,
        dedupeKey: 'funnel.browse_spike:app_1:2026-11-30',
        payload,
      },
    ]);
  });

  it('keys a jump by competitor and day, whatever its size', () => {
    const payload = ratingSpike();

    expect(outboxRows(payload)).toEqual([
      {
        event: 'competitor.rating_spike',
        appId: 'c',
        keywordId: null,
        dedupeKey: 'competitor.rating_spike:c:2026-11-03',
        payload,
      },
    ]);
    expect(outboxRows(ratingSpike({ added: 2000 }))[0].dedupeKey).toBe(
      'competitor.rating_spike:c:2026-11-03',
    );
  });

  it('shares a key within a day and splits two days', () => {
    const key = (payload: Parameters<typeof outboxRows>[0]) =>
      outboxRows(payload)[0].dedupeKey;

    expect(key(ratingDropped({ to: 4.43 }))).toBe(key(ratingDropped()));
    expect(key(ratingDropped({ toDate: '2026-11-04' }))).not.toBe(
      key(ratingDropped()),
    );
    expect(key(reviewSpike({ count: 40 }))).toBe(key(reviewSpike()));
    expect(key(reviewSpike({ date: '2026-11-03' }))).not.toBe(
      key(reviewSpike()),
    );
  });
});

describe('outboxRows for the availability events', () => {
  it('keys a delisting by app and the moment it was recorded', () => {
    expect(outboxRows(appDelisted())).toEqual([
      {
        event: 'app.delisted',
        appId: 'a',
        keywordId: null,
        dedupeKey: 'delisted:a:2026-11-03T03:10:00.000Z',
        payload: appDelisted(),
      },
    ]);
  });

  it('keeps a second transition of the same day as its own row', () => {
    const later = '2026-11-03T21:45:00.000Z';

    expect(
      outboxRows(appDelisted({ occurredAt: later }))[0].dedupeKey,
    ).not.toBe(outboxRows(appDelisted())[0].dedupeKey);
    expect(
      outboxRows(appUnlistedMarket({ occurredAt: later }))[0].dedupeKey,
    ).not.toBe(outboxRows(appUnlistedMarket())[0].dedupeKey);
  });

  it('keys an unlisted market by app, market and the moment it was recorded', () => {
    const key = (market: string) =>
      outboxRows(appUnlistedMarket({ market }))[0].dedupeKey;

    expect(key('de')).toBe('unlisted:a:de:2026-11-03T03:10:00.000Z');
    expect(key('fr')).not.toBe(key('de'));
    expect(
      outboxRows(appUnlistedMarket({ trackedKeywords: 3 }))[0].dedupeKey,
    ).toBe(key('de'));
  });
});

describe('outboxRows for a deeper rating drop', () => {
  it('keys a deeper drop of the same day on its own', () => {
    const key = (dropTenths: number) =>
      outboxRows(ratingDropped({ dropTenths }))[0].dedupeKey;

    expect(key(3)).not.toBe(key(2));
    expect(key(2)).toBe(key(2));
  });
});

describe('outboxRows keyword column', () => {
  const dropped: RankDroppedPayload = {
    event: 'rank.dropped',
    occurredAt: milestone.occurredAt,
    app: milestone.app,
    keyword: milestone.keyword,
    from: 9,
    to: 15,
    fromDepth: RANK_DEPTH,
    toDepth: RANK_DEPTH,
    threshold: 5,
  };
  const entrant: SerpEntrantPayload = {
    event: 'serp.entrant',
    occurredAt: milestone.occurredAt,
    keyword: { id: 'kw9', text: 'game' },
    date: '2026-07-22',
    entrants: [],
  };
  const changed: MetadataChangedPayload = {
    event: 'metadata.changed',
    occurredAt: milestone.occurredAt,
    app: { id: 'app1', name: 'App One', isCompetitor: false },
    changes: [
      { field: 'title', before: 'a', after: 'b' },
      { field: 'subtitle', before: 'c', after: 'd' },
    ],
  };
  const negative: ReviewNegativePayload = {
    event: 'review.negative',
    occurredAt: milestone.occurredAt,
    app: milestone.app,
    review: {
      score: 1,
      title: 'Bad',
      text: 'crashes',
      version: '1.0',
      reviewedAt: milestone.occurredAt,
    },
  };
  const keywordIds = (payload: Parameters<typeof outboxRows>[0]) =>
    outboxRows(payload).map((row) => row.keywordId);

  it.each([
    ['a rank drop', dropped, 'kw1'],
    ['a rank gain', { ...dropped, event: 'rank.improved' as const }, 'kw1'],
    ['a milestone', milestone, 'kw1'],
    ['a first ranking', firstRanking, 'kw1'],
    ['an overtake', overtake, 'kw1'],
    ['an action about a keyword', actionOpened, 'k1'],
  ])('stores the keyword of %s', (_case, payload, keywordId) => {
    expect(keywordIds(payload)).toEqual([keywordId]);
  });

  it('stores the keyword of an entrant, which has no app', () => {
    expect(outboxRows(entrant)).toMatchObject([
      { appId: null, keywordId: 'kw9' },
    ]);
  });

  it.each([
    ['a metadata change', changed, [null, null]],
    ['a negative review', negative, [null]],
    [
      'a new review',
      {
        ...negative,
        event: 'review.new' as const,
        review: { ...negative.review, author: 'Sam' },
      },
      [null],
    ],
    ['a chart entry', chartEntered(), [null]],
    ['a chart exit', chartLeft(), [null]],
    ['a chart milestone', chartMilestone({ from: null, to: 7 }), [null]],
    ['an action without a keyword', { ...actionOpened, keyword: null }, [null]],
  ])('stores no keyword for %s', (_case, payload, expected) => {
    expect(keywordIds(payload)).toEqual(expected);
  });
});

describe('CONFIRMED_KEY_PREFIXES', () => {
  const dropped: RankDroppedPayload = {
    event: 'rank.dropped',
    occurredAt: milestone.occurredAt,
    app: milestone.app,
    keyword: milestone.keyword,
    from: 9,
    to: 15,
    fromDepth: RANK_DEPTH,
    toDepth: RANK_DEPTH,
    threshold: 5,
  };
  const keyOf = (payload: Parameters<typeof outboxRows>[0]): string =>
    outboxRows(payload)[0].dedupeKey;
  const confirmedKey = (key: string) =>
    CONFIRMED_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));

  it('names the two confirmed copies', () => {
    expect(CONFIRMED_KEY_PREFIXES).toEqual([
      'rank.confirmed:',
      'milestone.confirmed:',
    ]);
  });

  it('starts the key of a confirmed drop and exit with its prefix', () => {
    expect(keyOf({ ...dropped, confirmed: true })).toMatch(
      new RegExp(`^${CONFIRMED_KEY_PREFIXES[0]}`),
    );
    expect(keyOf({ ...milestone, direction: 'left', confirmed: true })).toMatch(
      new RegExp(`^${CONFIRMED_KEY_PREFIXES[1]}`),
    );
  });

  it('starts an ordinary key with neither prefix', () => {
    expect(confirmedKey(keyOf(dropped))).toBe(false);
    expect(confirmedKey(keyOf(milestone))).toBe(false);
  });
});
