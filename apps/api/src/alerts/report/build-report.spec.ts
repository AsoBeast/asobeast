import type {
  AlertBatchPayload,
  MetadataChangedPayload,
} from '@asobeast/shared';
import {
  alpha,
  batch,
  competitorBatch,
  emptySection,
  improved,
  negative,
  newReview,
  worstCaseBatch,
} from '../email-fixtures.fixture';
import {
  chartEntered,
  chartMilestone,
  chartMoveBatch,
  withoutChartMoves,
} from '../chart-events.fixture';
import { milestone } from '../rank-events.fixture';
import {
  appDelisted,
  appUnlistedMarket,
  funnelSpike,
  listingBatch,
  listingSection,
  rival,
  ratingDropped,
  ratingSpike,
  reviewSpike,
} from '../listing-events.fixture';
import { buildReport, DEFAULT_CAPS, reportCounts } from './build-report';
import { MOVES_PER_APP, OWNED_GROUP_KINDS } from './report';

const ORIGIN = 'https://aso.example.com';
const ICON = 'https://is1-ssl.mzstatic.com/image/thumb/alpha/512x512bb.jpg';

const owned = (apps: AlertBatchPayload['apps']): AlertBatchPayload => ({
  ...batch,
  totals: { events: apps.length, apps: apps.length },
  apps,
});

describe('buildReport', () => {
  it('heads the daily report with its counts and dates', () => {
    const report = buildReport(batch, ORIGIN);

    expect(report).toMatchObject({
      kind: 'batch',
      event: 'alerts.batch',
      emoji: '📊',
      headline: 'Daily app update: 3 changes across 2 apps',
      dateLabel: '22 Jul 2026',
      window: batch.window,
      link: { href: `${ORIGIN}/`, label: 'Open AsoBeast' },
      omittedApps: 0,
      facts: [],
    });
  });

  it('heads the competitor watch and an older report without a scope', () => {
    expect(buildReport(competitorBatch, null)).toMatchObject({
      emoji: '🔭',
      headline: 'Competitor watch: 1 change across 1 competitor',
    });
    expect(buildReport(worstCaseBatch(null), null)).toMatchObject({
      emoji: '📊',
      headline: 'Daily update: 9999 changes across 12 apps',
    });
  });

  it('keeps the identity of each app and links its page', () => {
    const report = buildReport(
      owned([{ ...alpha, app: { ...alpha.app, iconUrl: ICON } }]),
      ORIGIN,
    );

    expect(report.apps[0]).toMatchObject({
      id: 'a',
      identity: {
        name: 'Alpha',
        iconUrl: ICON,
        store: 'APP_STORE',
        country: 'us',
        role: 'primary',
      },
      link: { href: `${ORIGIN}/apps/a`, label: 'Open app' },
      competitors: [],
    });
  });

  it('names an app without a name and has no icon an older payload lacks', () => {
    const report = buildReport(
      owned([{ ...alpha, app: { ...alpha.app, name: null } }]),
      null,
    );

    expect(report.apps[0].identity).toMatchObject({
      name: 'An app',
      iconUrl: null,
    });
  });

  it('orders the groups of an app and titles them', () => {
    const section = {
      ...emptySection(alpha.app),
      changes: alpha.changes,
      rankDrops: alpha.rankDrops,
      rankImprovements: [improved],
      rankMilestones: [milestone()],
    };

    expect(
      buildReport(owned([section]), null).apps[0].groups.map((group) => [
        group.kind,
        group.title,
        group.tone,
      ]),
    ).toEqual([
      ['rankDrops', 'Rank drops', 'down'],
      ['rankImprovements', 'Rank improvements', 'up'],
      ['milestones', 'Milestones', 'up'],
      ['changes', 'Listing changes', 'neutral'],
    ]);
  });

  it('groups new reviews after negative reviews', () => {
    const section = {
      ...emptySection(alpha.app),
      negativeReviews: [negative],
      newReviews: [newReview],
    };

    expect(
      buildReport(owned([section]), null).apps[0].groups.map((group) => [
        group.kind,
        group.title,
      ]),
    ).toEqual([
      ['negativeReviews', 'Negative reviews'],
      ['newReviews', 'New reviews'],
    ]);
  });

  it('caps new reviews at the row cap and links the reviews page', () => {
    const reviews = Array.from({ length: 25 }, () => newReview);
    const [group] = buildReport(
      owned([{ ...emptySection(alpha.app), newReviews: reviews }]),
      ORIGIN,
    ).apps[0].groups;

    expect(group.rows).toHaveLength(DEFAULT_CAPS.rows);
    expect(group.total).toBe(25);
    expect(group.link).toEqual({
      href: `${ORIGIN}/apps/a/reviews?score=5`,
      label: 'See all 25 in AsoBeast',
    });
  });

  it.each([
    [[5, 4], 'up'],
    [[1, 2], 'down'],
    [[5, 1], 'neutral'],
  ] as const)('tones new reviews of %j %s', (scores, tone) => {
    const newReviews = scores.map((score) => ({
      ...newReview,
      review: { ...newReview.review, score },
    }));
    const [group] = buildReport(
      owned([{ ...emptySection(alpha.app), newReviews }]),
      null,
    ).apps[0].groups;

    expect(group.tone).toBe(tone);
  });

  it('builds no new review group for a section queued before it existed', () => {
    const report = buildReport(
      owned([{ ...emptySection(alpha.app), negativeReviews: [negative] }]),
      null,
    );

    expect(report.apps[0].groups.map((group) => group.kind)).toEqual([
      'negativeReviews',
    ]);
  });

  it('cuts a rank group at five moves and keeps the total', () => {
    const report = buildReport(worstCaseBatch('owned_apps'), ORIGIN);
    const drops = report.apps[0].groups[0];

    expect(drops.rows).toHaveLength(MOVES_PER_APP);
    expect(drops.total).toBe(25);
    expect(drops.link).toEqual({
      href: `${ORIGIN}/apps/app_0/keywords`,
      label: 'See all 25 in AsoBeast',
    });
  });

  it('cuts the apps at the app cap and counts the rest', () => {
    const report = buildReport(worstCaseBatch('owned_apps'), null);

    expect(report.apps).toHaveLength(DEFAULT_CAPS.apps);
    expect(report.omittedApps).toBe(2);
  });

  it('nests competitors under their primary app in the competitor watch', () => {
    const report = buildReport(competitorBatch, ORIGIN);
    const [primary] = report.apps;

    expect(primary.groups).toEqual([]);
    expect(primary.competitors).toHaveLength(1);
    expect(primary.competitors[0]).toMatchObject({
      id: 'c',
      identity: { name: 'Charlie', role: 'competitor' },
      link: { href: `${ORIGIN}/apps/c` },
    });
    expect(primary.competitors[0].groups).toEqual([
      {
        kind: 'changes',
        title: 'Listing changes',
        tone: 'neutral',
        rows: [
          { kind: 'change', field: 'Subtitle', before: '"a"', after: '"b"' },
        ],
        total: 1,
        link: {
          href: `${ORIGIN}/apps/a/changes`,
          label: 'See all 1 in AsoBeast',
        },
      },
    ]);
  });

  it('cuts competitors at their cap and links the page that lists them', () => {
    const report = buildReport(worstCaseBatch('competitors'), ORIGIN);
    const [primary] = report.apps;

    expect(primary.competitors).toHaveLength(DEFAULT_CAPS.competitors);
    expect(primary.omittedCompetitors).toBe(2);
    expect(primary.competitorsLink).toEqual({
      href: `${ORIGIN}/apps/app_0/competitors`,
      label: 'See all 12 competitors',
    });
  });

  it('gives an older report without a scope both owned groups and competitors', () => {
    const [app] = buildReport(worstCaseBatch(null), null).apps;

    expect(app.groups.length).toBeGreaterThan(0);
    expect(app.competitors.length).toBeGreaterThan(0);
  });

  it('tones a report by the groups it holds', () => {
    const up = { ...emptySection(alpha.app), rankImprovements: [improved] };
    const neutral = { ...emptySection(alpha.app), changes: alpha.changes };

    expect(buildReport(owned([up]), null).tone).toBe('up');
    expect(buildReport(owned([alpha]), null).tone).toBe('down');
    expect(buildReport(owned([up, alpha]), null).tone).toBe('mixed');
    expect(buildReport(owned([neutral]), null).tone).toBe('neutral');
    expect(
      buildReport(
        owned([
          {
            ...emptySection(alpha.app),
            rankMilestones: [milestone({ direction: 'left' })],
          },
        ]),
        null,
      ).apps[0].groups[0].tone,
    ).toBe('down');
  });

  it('builds an empty report for an empty batch', () => {
    expect(buildReport(owned([]), null)).toMatchObject({
      apps: [],
      omittedApps: 0,
      tone: 'neutral',
    });
  });

  it('builds a report of thousands of events in well under a second', () => {
    const payload = worstCaseBatch(null);
    const started = performance.now();

    buildReport(payload, ORIGIN);

    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe('reportCounts', () => {
  it('counts every kind of fact across the apps', () => {
    expect(reportCounts(batch)).toEqual({
      availability: 0,
      rankDrops: 1,
      rankImprovements: 0,
      milestones: 0,
      firstRankings: 0,
      overtakes: 0,
      chartMoves: 0,
      serpEntrants: 1,
      changes: 1,
      ratingDrops: 0,
      negativeReviews: 0,
      newReviews: 0,
      reviewSpikes: 0,
      funnelSpikes: 0,
      actions: 0,
    });
  });

  it('counts new reviews', () => {
    expect(
      reportCounts({
        ...batch,
        apps: [
          { ...alpha, newReviews: [newReview, newReview] },
          { ...emptySection(alpha.app), newReviews: [newReview] },
        ],
      }).newReviews,
    ).toBe(3);
  });
});

describe('buildReport with chart moves', () => {
  const reachedTop10 = chartMilestone({ from: null, to: 7 });
  const moves = chartMoveBatch(chartEntered(), reachedTop10);
  const chartGroup = (payload: AlertBatchPayload, origin: string | null) =>
    buildReport(payload, origin).apps[0]?.groups.find(
      (group) => group.kind === 'chartMoves',
    );

  it('places the chart moves after the milestones and before the listing changes', () => {
    const section = {
      ...moves.apps[0],
      rankMilestones: [milestone()],
      changes: alpha.changes,
    };

    expect(
      buildReport(owned([section]), null).apps[0].groups.map((group) => [
        group.kind,
        group.title,
        group.tone,
      ]),
    ).toEqual([
      ['milestones', 'Milestones', 'up'],
      ['chartMoves', 'Chart moves', 'up'],
      ['changes', 'Listing changes', 'neutral'],
    ]);
  });

  it('lists one merged row per chart and day', () => {
    expect(chartGroup(moves, null)).toMatchObject({
      total: 1,
      rows: [
        {
          kind: 'move',
          label: 'Top free · Productivity',
          from: '>100',
          to: '#7',
          note: 'entered the chart · entered the top 10',
        },
      ],
    });
  });

  it('links the group to the chart page only with an origin', () => {
    expect(chartGroup(moves, ORIGIN)?.link).toEqual({
      href: `${ORIGIN}/charts?store=APP_STORE&country=us&genre=6007&device=iphone`,
      label: 'See all 1 in AsoBeast',
    });
    expect(chartGroup(moves, null)?.link).toBeNull();
  });

  it('reads a section queued before chart moves existed', () => {
    const queued = { ...moves, apps: [withoutChartMoves(moves.apps[0])] };

    expect(() => buildReport(queued, ORIGIN)).not.toThrow();
    expect(chartGroup(queued, ORIGIN)).toBeUndefined();
    expect(reportCounts(queued).chartMoves).toBe(0);
  });

  it('shows no chart moves in the competitor watch', () => {
    expect(
      chartGroup({ ...moves, scope: 'competitors' }, ORIGIN),
    ).toBeUndefined();
  });

  it('counts the merged moves, not the events', () => {
    expect(reportCounts(moves).chartMoves).toBe(1);
  });
});

describe('buildReport with rating drops and review spikes', () => {
  const section = listingSection({
    changes: [],
    ratingDrops: [ratingDropped()],
    newReviews: [],
    reviewSpikes: [reviewSpike(), reviewSpike({ date: '2026-11-03' })],
  });
  const payload = listingBatch(section, [
    ratingDropped(),
    reviewSpike(),
    reviewSpike({ date: '2026-11-03' }),
  ]);

  it('titles the groups and places them in their order', () => {
    const groups = buildReport(payload, ORIGIN).apps[0].groups;

    expect(
      groups.map((group) => [group.kind, group.title, group.tone]),
    ).toEqual([
      ['ratingDrops', 'Rating drops', 'down'],
      ['reviewSpikes', 'Review spikes', 'down'],
    ]);
    expect(OWNED_GROUP_KINDS.indexOf('ratingDrops')).toBe(
      OWNED_GROUP_KINDS.indexOf('changes') + 1,
    );
    expect(OWNED_GROUP_KINDS.indexOf('reviewSpikes')).toBe(
      OWNED_GROUP_KINDS.indexOf('newReviews') + 1,
    );
  });

  it('caps the rows and links the reviews page', () => {
    const groups = buildReport(payload, ORIGIN, {
      apps: 10,
      competitors: 10,
      rows: 1,
    }).apps[0].groups;
    const spikes = groups.find((group) => group.kind === 'reviewSpikes');

    expect(spikes).toMatchObject({
      total: 2,
      link: {
        href: `${ORIGIN}/apps/a/reviews`,
        label: 'See all 2 in AsoBeast',
      },
    });
    expect(spikes?.rows).toHaveLength(1);
  });

  it('counts both kinds', () => {
    expect(reportCounts(payload)).toMatchObject({
      ratingDrops: 1,
      reviewSpikes: 2,
    });
  });

  it('builds neither group for a section without them', () => {
    const groups = buildReport(listingBatch(listingSection(), []), ORIGIN)
      .apps[0];

    expect(groups?.groups ?? []).toEqual([]);
  });
});

describe('buildReport with store funnel spikes', () => {
  const payload = listingBatch(
    listingSection({ funnelSpikes: [funnelSpike()] }),
    [funnelSpike()],
  );

  it('titles the group and words its row as the alert', () => {
    expect(buildReport(payload, ORIGIN).apps[0].groups).toEqual([
      {
        kind: 'funnelSpikes',
        title: 'Store funnel spikes',
        tone: 'up',
        total: 1,
        link: {
          href: `${ORIGIN}/alerts?app=a&type=funnel.browse_spike,funnel.install_spike,funnel.new_market`,
          label: 'See all 1 in AsoBeast',
        },
        rows: [
          {
            kind: 'text',
            text: 'Browse impressions of My App were 6 times their usual level on 30 Oct 2026',
            detail: 'US 1,400, usually 200 · DE 240',
          },
        ],
      },
    ]);
  });

  it('counts them', () => {
    expect(reportCounts(payload).funnelSpikes).toBe(1);
  });
});

describe('buildReport with store availability', () => {
  it('puts the availability group first in an owned app', () => {
    const section = listingSection({
      availability: [appDelisted()],
      ratingDrops: [ratingDropped()],
    });
    const groups = buildReport(
      listingBatch(section, [appDelisted(), ratingDropped()]),
      ORIGIN,
    ).apps[0].groups;

    expect(
      groups.map((group) => [group.kind, group.title, group.tone]),
    ).toEqual([
      ['availability', 'Store availability', 'down'],
      ['ratingDrops', 'Rating drops', 'down'],
    ]);
    expect(groups[0].rows).toEqual([
      { kind: 'text', text: 'No longer listed in the App Store', detail: null },
    ]);
    expect(groups[0].link).toBeNull();
  });

  it('builds the group in a competitor card without a link', () => {
    const lost = appUnlistedMarket({ app: rival });
    const section = listingSection({
      competitors: [
        {
          app: { id: 'c', name: 'Rival', store: 'APP_STORE', country: 'us' },
          changes: [],
          availability: [lost],
        },
      ],
    });
    const payload = {
      ...listingBatch(section, [lost]),
      scope: 'competitors' as const,
    };

    const [card] = buildReport(payload, ORIGIN, {
      apps: 10,
      competitors: 10,
      rows: 0,
    }).apps[0].competitors;

    expect(card.groups).toEqual([
      expect.objectContaining({
        kind: 'availability',
        tone: 'neutral',
        total: 1,
        link: null,
      }),
    ]);
    expect(reportCounts(payload).availability).toBe(1);
  });
});

describe('buildReport with competitor rating jumps', () => {
  it('lists the jump neutral between availability and changes', () => {
    const gone = appDelisted({ app: rival });
    const jump = ratingSpike();
    const renamed: MetadataChangedPayload = {
      event: 'metadata.changed',
      occurredAt: jump.occurredAt,
      app: rival,
      changes: [{ field: 'title', before: 'Rival', after: 'Rival Focus' }],
    };
    const section = listingSection({
      competitors: [
        {
          app: { id: 'c', name: 'Rival', store: 'APP_STORE', country: 'us' },
          changes: [renamed],
          availability: [gone],
          ratingSpikes: [jump],
        },
      ],
    });
    const payload = {
      ...listingBatch(section, [gone, jump, renamed]),
      scope: 'competitors' as const,
    };

    const [card] = buildReport(payload, ORIGIN).apps[0].competitors;

    expect(card.groups.map(({ kind }) => kind)).toEqual([
      'availability',
      'ratingJumps',
      'changes',
    ]);
    expect(card.groups[1]).toEqual({
      kind: 'ratingJumps',
      title: 'Rating jumps',
      tone: 'neutral',
      rows: [
        {
          kind: 'text',
          text: '3 Nov 2026 · 1,240 ratings gained, usually 30 a day',
          detail: null,
        },
      ],
      total: 1,
      link: null,
    });
  });
});

describe('buildReport move caps', () => {
  const many = <T>(count: number, make: (index: number) => T): T[] =>
    Array.from({ length: count }, (_, index) => make(index));
  const moves = many(28, (index) => ({
    ...alpha.rankDrops[0],
    keyword: {
      ...alpha.rankDrops[0].keyword,
      id: `k${index}`,
      text: `k${index}`,
    },
  }));
  const report = (rankDrops: typeof moves, rows = DEFAULT_CAPS.rows) =>
    buildReport({ ...batch, apps: [{ ...alpha, rankDrops }] }, ORIGIN, {
      ...DEFAULT_CAPS,
      rows,
    }).apps[0].groups.find((group) => group.kind === 'rankDrops');

  it('lists five moves of a rank group and keeps the total', () => {
    expect(report(moves)).toMatchObject({ total: 28 });
    expect(report(moves)?.rows).toHaveLength(5);
  });

  it('lowers the move cap with a smaller tier and never raises it', () => {
    expect(report(moves, 3)?.rows).toHaveLength(3);
  });

  it('lists a group of four whole', () => {
    expect(report(moves.slice(0, 4))).toMatchObject({ total: 4 });
    expect(report(moves.slice(0, 4))?.rows).toHaveLength(4);
  });

  it('keeps the row cap for a group that is not a move', () => {
    const changes = many(28, (index) => ({
      ...alpha.changes[0],
      changes: [
        { field: 'title' as const, before: `a${index}`, after: `b${index}` },
      ],
    }));
    const group = buildReport(
      { ...batch, apps: [{ ...alpha, changes }] },
      ORIGIN,
    ).apps[0].groups.find((entry) => entry.kind === 'changes');

    expect(group?.rows).toHaveLength(DEFAULT_CAPS.rows);
  });
});
