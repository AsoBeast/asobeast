import {
  AlertBatchAppSection,
  AlertBatchPayload,
  AlertPayload,
  KeywordAddUncoveredEvidence,
  POSSIBLE_BRAND_BLOCK,
  RANK_DEPTH,
} from '@asobeast/shared';
import { ACTION_RULE_TITLES } from '@asobeast/shared';
import type { AlertEmailContext } from './emails/alert-footer';
import {
  formatBatchEmail,
  formatEmail,
  HTML_BUDGET_BYTES,
} from './email-format';
import {
  appDelisted,
  appUnlistedMarket,
  funnelSpike,
  listingBatch,
  listingSection,
  rival,
  ratingDropped,
  reviewSpike,
} from './listing-events.fixture';
import {
  actionOpened,
  alpha,
  batch,
  bravo,
  competitorAlpha,
  competitorBatch,
  emptySection,
  digest,
  digestWithGroups,
  dropped,
  droppedOut,
  improved,
  LONG_ICON_URL,
  metadata,
  batchWithNewReviews,
  negative,
  newReview,
  worstCaseBatch,
} from './email-fixtures.fixture';
import {
  firstRanking,
  milestone,
  overtake,
  rankEventSection,
  withoutRankEvents,
} from './rank-events.fixture';
import {
  chartEntered,
  chartMilestone,
  chartMoveBatch,
} from './chart-events.fixture';

describe('the same phrase in two markets', () => {
  const inMarket = (country: string) => ({
    ...dropped,
    keyword: { ...dropped.keyword, country },
  });

  it('subjects each market distinguishably', async () => {
    expect((await formatEmail(inMarket('us'))).subject).not.toBe(
      (await formatEmail(inMarket('de'))).subject,
    );
  });

  it('names the market in the body', async () => {
    expect((await formatEmail(inMarket('de'))).text).toContain(
      'fitness app (DE)',
    );
  });

  it('renders a queued payload that predates the market scope', async () => {
    const legacy = {
      ...dropped,
      keyword: { id: 'kw_1', text: 'fitness app' },
    } as unknown as typeof dropped;

    expect((await formatEmail(legacy)).subject).toContain('"fitness app"');
  });
});

describe('formatEmail', () => {
  it('subjects a rank drop with its positions and storefront', async () => {
    const email = await formatEmail(dropped);
    expect(email.subject).toBe(
      '[asobeast] My App dropped from #4 to #12 for "fitness app" in US',
    );
    expect(email.text).toContain('From: #4');
    expect(email.text).toContain('To: #12');
    expect(email.html).toContain('<table');
  });

  it('renders a drop out using its captured depth', async () => {
    expect((await formatEmail(droppedOut)).subject).toBe(
      '[asobeast] My App fell out of the top 100 for "fitness app" in US, from #3',
    );
  });

  it('subjects a rank improvement', async () => {
    expect((await formatEmail(improved)).subject).toBe(
      '[asobeast] My App climbed from #20 to #7 for "habit tracker" in DE',
    );
  });

  it('lists the changed fields for a metadata change', async () => {
    const email = await formatEmail(metadata);
    expect(email.subject).toBe('[asobeast] My App changed its title and icon');
    expect(email.text).toContain('Title: "A" → "B"');
    expect(email.text).toContain('Icon: Changed');
    expect(email.text).not.toContain('→ y');
  });

  it('renders stars and version for a negative review', async () => {
    const email = await formatEmail(negative);
    expect(email.subject).toBe(
      '[asobeast] A 1 star review of My App, v2.0.0: "Crashes on <launch>"',
    );
    expect(email.text).toContain('Rating: ★☆☆☆☆');
    expect(email.text).toContain('Crashes on <launch>');
  });

  it('names a rating only review instead of printing an empty row', async () => {
    const email = await formatEmail({
      ...negative,
      review: { ...negative.review, text: '' },
    });
    expect(email.text).toContain('Review: no written review');
    expect(email.html).toContain('no written review');
  });

  it('escapes html in review content', async () => {
    expect((await formatEmail(negative)).html).toContain(
      'Crashes on &lt;launch&gt;',
    );
  });

  it('caps the weekly digest at ten apps with a more line', async () => {
    const email = await formatEmail(digest);
    expect(email.subject).toBe(
      '[asobeast] Weekly digest: 12 apps, 6 to 13 Jul 2026',
    );
    expect(email.text).toContain('+2 more');
    expect(email.text).toContain('Window: 6 to 13 Jul 2026');
  });

  it('omits the linked apps section when the digest has no groups', async () => {
    expect((await formatEmail(digest)).text).not.toContain('Linked apps');
  });

  it('appends the audit score and delta to the app line', async () => {
    expect((await formatEmail(digest)).text).toContain('Audit 78 (+3)');
  });

  it('renders linked apps before the per-app lines', async () => {
    const { text } = await formatEmail(digestWithGroups);
    expect(text).toContain('Linked apps');
    expect(text).toContain('Habit: vis 61 (-2.5)');
    expect(text.indexOf('Linked apps')).toBeLessThan(text.indexOf('App 0:'));
  });
});

describe('formatBatchEmail', () => {
  it.each([
    [
      { from: '2026-10-13T15:41:20.146Z', to: '2026-10-14T15:41:25.371Z' },
      '13 to 14 Oct 2026',
    ],
    [
      { from: '2026-10-14T15:41:20.146Z', to: '2026-10-14T15:41:25.371Z' },
      '14 Oct 2026',
    ],
    [{ from: '2026-07-21', to: '2026-07-22' }, '21 to 22 Jul 2026'],
  ])('prints the report window %j as dates', async (window, line) => {
    const email = await formatBatchEmail({ ...batch, window });

    expect(email.text).toContain(line);
    expect(email.html).toContain(line);
    expect(email.text).not.toMatch(/T\d{2}:\d{2}/);
  });

  it('heads the report with its counts and leads the subject with its most urgent change', async () => {
    const email = await formatBatchEmail(batch);
    expect(email.subject).toBe(
      '[asobeast] Alpha dropped from #3 to #12 for "game" in US and 2 more changes',
    );
    expect(email.text.split('\n')[0]).toBe(
      'Daily app update: 3 changes across 2 apps',
    );
    expect(email.html).toContain(
      'Summary: 1 rank drop · 1 top 10 entrant · 1 listing change',
    );
  });

  it('uses plural app wording for multiple apps and singular otherwise', async () => {
    const single = await formatBatchEmail({
      ...batch,
      apps: [bravo],
      totals: { events: 1, apps: 1 },
    });
    expect(single.text.split('\n')[0]).toBe(
      'Daily app update: 1 change across 1 app',
    );
  });

  it('omits empty sections from the rendered card', async () => {
    const email = await formatBatchEmail(batch);
    expect(email.text).toContain('Rank drops');
    expect(email.text).not.toContain('Rank improvements');
    expect(email.text).toContain('New in the top 10');
  });

  it('nests competitor activity under the primary app', async () => {
    const email = await formatBatchEmail(competitorBatch);
    expect(email.subject).toBe(
      '[asobeast] Competitor watch: 1 change across 1 competitor',
    );
    expect(email.text).toContain('Alpha\nYour app · App Store · US');
    expect(email.text).toContain('  Charlie\n  Competitor · App Store · US');
    expect(email.html).toContain('Your app · App Store · US');
    expect(email.html).toContain('Competitor · App Store · US');
    expect(email.html.indexOf('Alpha')).toBeLessThan(
      email.html.indexOf('Charlie'),
    );
  });

  it('renders queued legacy mixed batches without a scope', async () => {
    const legacy = {
      ...batch,
      totals: { events: 4, apps: 2 },
      apps: [{ ...alpha, competitors: competitorAlpha.competitors }, bravo],
    };
    Reflect.deleteProperty(legacy, 'scope');

    const email = await formatBatchEmail(legacy);

    expect(email.subject).toBe(
      '[asobeast] Daily update: 4 changes across 2 apps',
    );
    expect(email.text).toContain('Rank drops');
    expect(email.text).toContain('  Charlie\n  Competitor · App Store · US');
    expect(email.html).toContain('Listing changes');
  });

  it('truncates long metadata values', async () => {
    const email = await formatBatchEmail(batch);
    expect(email.text).toContain('…');
    expect(email.text).not.toContain('x'.repeat(200));
  });

  it('labels each app with its store and country', async () => {
    const email = await formatBatchEmail(batch);
    expect(email.text).toContain('Alpha\nApp Store · US');
    expect(email.text).toContain('Bravo\nGoogle Play · GB');
  });

  it('renders zero totals and every owned section in severity order', async () => {
    const empty = await formatBatchEmail({
      ...batch,
      totals: { events: 0, apps: 0 },
      apps: [],
    });
    expect(empty.subject).toBe(
      '[asobeast] Daily app update: 0 changes across 0 apps',
    );

    const completeSection: AlertBatchAppSection = {
      ...alpha,
      rankImprovements: [
        {
          event: 'rank.improved',
          occurredAt: '2026-07-22T10:00:00.000Z',
          app: { id: 'a', name: 'Alpha' },
          keyword: { id: 'k3', text: 'emoji 🚀' },
          from: 20,
          to: 3,
          fromDepth: RANK_DEPTH,
          toDepth: RANK_DEPTH,
          threshold: 5,
        },
      ],
      serpEntrants: bravo.serpEntrants,
      negativeReviews: [
        {
          event: 'review.negative',
          occurredAt: '2026-07-22T10:00:00.000Z',
          app: { id: 'a', name: 'Alpha' },
          review: {
            score: 1,
            title: null,
            text: '<script>alert("bad")</script> '.repeat(10),
            version: null,
            reviewedAt: null,
          },
        },
      ],
    };
    const email = await formatBatchEmail({
      ...batch,
      totals: { events: 5, apps: 1 },
      apps: [completeSection],
    });
    const headings = [
      'Rank drops',
      'Rank improvements',
      'New in the top 10',
      'Listing changes',
      'Negative reviews',
    ];
    expect(headings.every((heading) => email.text.includes(heading))).toBe(
      true,
    );
    expect(
      headings.every(
        (heading, index) =>
          index === 0 ||
          email.text.indexOf(headings[index - 1]) < email.text.indexOf(heading),
      ),
    ).toBe(true);
    expect(email.text).toContain('emoji 🚀');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).not.toContain('<script>');
  });

  it('renders multiple competitor groups with null values and escaped HTML', async () => {
    const unsafeSection: AlertBatchAppSection = {
      ...emptySection({
        id: 'unsafe',
        name: '<Primary & Co>',
        store: 'APP_STORE',
        country: 'jp',
      }),
      competitors: [
        {
          app: {
            id: 'null-name',
            name: null,
            store: 'GOOGLE_PLAY',
            country: 'de',
          },
          changes: [
            {
              event: 'metadata.changed',
              occurredAt: '2026-07-22T10:00:00.000Z',
              app: { id: 'null-name', name: null, isCompetitor: true },
              changes: [
                {
                  field: 'description',
                  before: null,
                  after: '<b>新しい 🚀</b>',
                },
              ],
            },
          ],
        },
      ],
    };
    const email = await formatBatchEmail({
      ...competitorBatch,
      totals: { events: 2, apps: 2 },
      apps: [competitorAlpha, unsafeSection],
    });

    expect(email.subject).toBe(
      '[asobeast] Competitor watch: 2 changes across 2 competitors',
    );
    expect(email.text).toContain('  An app\n  Competitor · Google Play · DE');
    expect(email.text).toContain('Description: — → "<b>新しい 🚀</b>"');
    expect(email.html).toContain('&lt;Primary &amp; Co&gt;');
    expect(email.html).toContain('&lt;b&gt;新しい 🚀&lt;/b&gt;');
  });

  it('reports exact group, competitor and detail omissions', async () => {
    const sections = Array.from({ length: 11 }, (_, index) => ({
      ...alpha,
      app: { ...alpha.app, id: `app-${index}`, name: `App ${index}` },
    }));
    const groupLimited = await formatBatchEmail({
      ...batch,
      totals: { events: 11, apps: 11 },
      apps: sections,
    });
    expect(groupLimited.text).toContain('+1 more app');
    expect(groupLimited.text).not.toContain('App 10');

    const manyCompetitors = Array.from({ length: 11 }, (_, index) => ({
      ...competitorAlpha.competitors[0],
      app: {
        ...competitorAlpha.competitors[0].app,
        id: `competitor-${index}`,
        name: `Competitor ${index}`,
      },
    }));
    const detailChanges = Array.from({ length: 21 }, (_, index) => ({
      field: 'description' as const,
      before: `before ${index}`,
      after: `after ${index}`,
    }));
    manyCompetitors[0] = {
      ...manyCompetitors[0],
      changes: [
        {
          ...manyCompetitors[0].changes[0],
          changes: detailChanges,
        },
      ],
    };
    const limited = await formatBatchEmail({
      ...competitorBatch,
      totals: { events: 31, apps: 11 },
      apps: [{ ...competitorAlpha, competitors: manyCompetitors }],
    });
    expect(limited.text).toContain('+1 more competitor');
    expect(limited.text).toContain('      +1 more\n');
    expect(limited.text).not.toContain('Competitor 10');
  });

  it('is deterministic and bounds a 1,000-event report', async () => {
    const rankDrops = Array.from({ length: 1_000 }, (_, index) => ({
      ...alpha.rankDrops[0],
      keyword: { id: `keyword-${index}`, text: `keyword ${index}` },
    }));
    const large = {
      ...batch,
      totals: { events: 1_000, apps: 1 },
      apps: [{ ...alpha, rankDrops }],
    } satisfies AlertBatchPayload;
    const first = await formatBatchEmail(large);
    const second = await formatBatchEmail(large);

    expect(second).toEqual(first);
    expect(first.text).toContain('and 995 smaller moves');
    expect(first.text.length).toBeLessThan(10_000);
    expect(first.html.length).toBeLessThan(28_000);
    expect(first.text).toContain('22 Jul 2026');
    expect(first.html).toContain('22 Jul 2026');
  });
});

describe('formatEmail for action.opened', () => {
  it('renders the rule, priority, impact, evidence and link', async () => {
    const email = await formatEmail(actionOpened);
    const title = ACTION_RULE_TITLES['keyword.add_uncovered'];

    expect(email.subject).toBe(
      `[asobeast] High priority action for Alpha: ${title} (impact 71)`,
    );
    expect(email.text).toContain(`Rule: ${title}`);
    expect(email.text).toContain('Priority: High');
    expect(email.text).toContain('Impact: 71');
    expect(email.text).toContain('opportunity 67');
    expect(email.text).toContain('uncovered in title, subtitle, keyword field');
    expect(email.text).toContain(
      'https://aso.example.com/actions?action=act_1',
    );
  });

  it('says a suggestion needs a check, alone and in a batch', async () => {
    const single = await formatEmail(actionOpened);
    const batched = await formatBatchEmail({
      ...batch,
      totals: { events: 1, apps: 1 },
      apps: [{ ...emptySection(alpha.app), actions: [actionOpened] }],
    });

    for (const body of [single.text, single.html]) {
      expect(body).toContain(
        'Suggestions can be wrong. Check them before you change your listing.',
      );
    }
    for (const body of [batched.text, batched.html]) {
      expect(body).toContain(
        'New actions (suggestions can be wrong, check them first)',
      );
    }
  });

  it('asks about a possible brand by its name in a batch', async () => {
    const email = await formatBatchEmail({
      ...batch,
      totals: { events: 1, apps: 1 },
      apps: [
        {
          ...emptySection(alpha.app),
          actions: [
            {
              ...actionOpened,
              keyword: { id: 'kw_2', text: 'obsidian' },
              evidence: {
                ...actionOpened.evidence,
                blockedBy: [POSSIBLE_BRAND_BLOCK],
              } as KeywordAddUncoveredEvidence,
            },
          ],
        },
      ],
    });

    expect(email.subject).toContain(
      "Check whether a keyword is another app's name",
    );
    expect(email.text).toContain('"obsidian" · opportunity 67');
    expect(email.text).not.toContain('Add a high-opportunity keyword');
  });

  it('omits the link row entirely when no public url is configured', async () => {
    const email = await formatEmail({ ...actionOpened, link: null });

    expect(email.text).not.toContain('Open the action:');
    expect(email.text).not.toContain('localhost');
  });

  it('never leaks a review body into an email', async () => {
    const email = await formatEmail({
      ...actionOpened,
      evidence: {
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
    });

    expect(email.text).toContain('"crashes on launch" in 9 of 22');
    expect(email.text).not.toContain('r1');
  });

  it('counts new actions in the batched owned summary', async () => {
    const email = await formatBatchEmail({
      ...batch,
      totals: { events: 1, apps: 1 },
      apps: [{ ...emptySection(alpha.app), actions: [actionOpened] }],
    });

    expect(email.html).toContain('1 new action');
    expect(email.text).toContain('New actions');
    expect(email.text).toContain('impact 71');
  });
});

describe('the new review alert', () => {
  it('counts and lists new reviews with their authors in a batch', async () => {
    const email = await formatBatchEmail(batchWithNewReviews);

    expect(email.html).toContain('1 listing change · 2 new reviews');
    for (const part of [email.html, email.text]) {
      expect(part).toContain('New reviews');
      expect(part).toContain('Best habit tracker I have used');
      expect(part).toContain('Alex');
      expect(part).toContain('Works well, wish it synced');
    }
  });

  it('lists the author of a single new review', async () => {
    const email = await formatEmail(newReview);

    expect(email.subject).toBe(
      '[asobeast] A 5 star review of My App from Alex, v2.0.0: "Best habit tracker I have used"',
    );
    expect(email.text).toContain('Author: Alex');
  });
});

describe('formatEmail for the new rank events', () => {
  it('subjects a milestone and lists its move', async () => {
    const email = await formatEmail(milestone());

    expect(email.subject).toBe(
      '[asobeast] My App entered the top 10 for "habit tracker" in US: #14 → #8',
    );
    expect(email.text).toContain('Milestone: entered the top 10');
    expect(email.text).toContain('From: #14');
    expect(email.text).toContain('To: #8');
  });

  it('lists the position of a first ranking and both moves of an overtake', async () => {
    expect((await formatEmail(firstRanking())).text).toContain('Position: #37');
    const email = await formatEmail(overtake());
    expect(email.text).toContain('Competitor: Rival Focus');
    expect(email.text).toContain('Competitor position: #9 → #4');
    expect(email.text).toContain('Your position: #5 → #6');
  });
});

describe('formatBatchEmail for the new rank events', () => {
  const rankBatch = (section: AlertBatchAppSection): AlertBatchPayload => ({
    ...batch,
    totals: { events: 3, apps: 1 },
    apps: [section],
  });

  it('counts and lists the new blocks and escapes a competitor name', async () => {
    const section = rankEventSection();
    const email = await formatBatchEmail(
      rankBatch({
        ...section,
        overtakes: [
          overtake({
            competitor: { id: 'r', name: '<Rival & Co>', from: 9, to: 4 },
          }),
        ],
      }),
    );

    expect(email.html).toContain(
      'Summary: 1 milestone · 1 first ranking · 1 overtake',
    );
    for (const title of [
      'Milestones',
      'First rankings',
      'Overtaken by competitors',
    ]) {
      expect(email.text).toContain(title);
      expect(email.html).toContain(title);
    }
    expect(email.html).toContain('&lt;Rival &amp; Co&gt;');
    expect(email.html).not.toContain('<Rival & Co>');
  });

  it('leaves out the counts a section queued before the new arrays existed lacks', async () => {
    const email = await formatBatchEmail(
      rankBatch(withoutRankEvents(rankEventSection())),
    );

    expect(email.html).not.toMatch(/milestone|first ranking|overtake/);
  });
});

describe('formatBatchEmail for chart moves', () => {
  const moves = chartMoveBatch(
    chartEntered(),
    chartMilestone({ from: null, to: 7 }),
  );

  it('counts the merged chart moves in a stat and the summary', async () => {
    const email = await formatBatchEmail(moves);

    expect(email.html).toMatch(/>1<\/p><p[^>]*>Chart moves<\/p>/);
    expect(email.html).toMatch(/Summary: [^<]*1 chart move/);
  });

  it('lists the merged row in html and text', async () => {
    const email = await formatBatchEmail(moves);

    expect(email.text).toContain('Chart moves');
    expect(email.text).toContain(
      'Top free · Productivity  >100 → #7 · entered the chart · entered the top 10',
    );
    expect(email.html).toContain('Top free · Productivity');
    expect(email.html).toContain('entered the chart · entered the top 10');
  });

  it('subjects a single chart entry and opens the chart', async () => {
    const email = await formatEmail(chartEntered(), {
      origin: 'https://aso.example.com',
      unsubscribe: null,
    });

    expect(email.subject).toBe(
      '[asobeast] My App entered Top free · Productivity (US), at #7',
    );
    expect(email.html).toContain('Open the chart');
    expect(email.html).toContain('Top free · Productivity (US)');
  });
});

describe('formatEmail in the branded layout', () => {
  const linked = { origin: 'https://aso.example.com', unsubscribe: null };

  it('links an app event back to its app and to the alert settings', async () => {
    const { html } = await formatEmail(dropped, linked);
    expect(html).toContain('href="https://aso.example.com/apps/app_1"');
    expect(html).toContain('Open app');
    expect(html).toContain(
      'href="https://aso.example.com/settings#email-alerts"',
    );
    expect(html).toContain('Manage email alerts');
  });

  it('never links relatively without a web origin', async () => {
    const { html } = await formatEmail(dropped);
    expect(html).not.toMatch(/href="\//);
    expect(html).not.toContain('Manage email alerts');
  });

  it('turns the action link into the button and keeps it in the text', async () => {
    const { html, text } = await formatEmail(actionOpened, linked);
    expect(html).toContain(
      'href="https://aso.example.com/actions?action=act_1"',
    );
    expect(html).toContain('Open the action');
    expect(html).not.toMatch(/>Open<\/td>/);
    expect(text).toContain(
      'Open the action: https://aso.example.com/actions?action=act_1',
    );
  });

  it('opens AsoBeast from an event that names no app', async () => {
    const { html } = await formatEmail(
      {
        event: 'serp.entrant',
        occurredAt: '2026-07-22T10:00:00.000Z',
        keyword: { id: 'k2', text: 'planner' },
        date: '2026-07-22',
        entrants: [],
      },
      linked,
    );
    expect(html).toContain('href="https://aso.example.com/"');
    expect(html).toContain('Open AsoBeast');
  });

  it('opens AsoBeast from the weekly digest', async () => {
    const { html } = await formatEmail(digestWithGroups, linked);
    expect(html).toContain('href="https://aso.example.com/"');
    expect(html).toContain('Open AsoBeast');
    expect(html.indexOf('Linked apps')).toBeLessThan(html.indexOf('App 0'));
  });

  it('escapes quotes in review text in html only', async () => {
    const { html, text } = await formatEmail({
      ...negative,
      review: { ...negative.review, text: `It's "broken"` },
    });
    expect(html).toContain('It&#x27;s &quot;broken&quot;');
    expect(text).toContain(`It's "broken"`);
  });
});

describe('formatBatchEmail in the branded layout', () => {
  const linked = { origin: 'https://aso.example.com', unsubscribe: null };

  it.each([['owned_apps'], ['competitors'], [null]] as const)(
    'keeps the largest %s report and its footer under the clipping threshold',
    async (scope) => {
      const { html } = await formatBatchEmail(worstCaseBatch(scope), linked);
      expect(Buffer.byteLength(html)).toBeLessThan(HTML_BUDGET_BYTES);
      expect(html).toContain('subscribes to AsoBeast email alerts');
    },
  );

  it.each([['owned_apps'], ['competitors'], [null]] as const)(
    'draws one icon per card of the largest %s report and stays under budget',
    async (scope) => {
      const { html } = await formatBatchEmail(worstCaseBatch(scope), linked);
      const icons = html.split(`src="${LONG_ICON_URL}"`).length - 1;
      const cards =
        html.match(
          />(Mindful Sleep and Meditation Coach|Rival Sleep Studio) \d+<\/a>/g,
        ) ?? [];

      expect(Buffer.byteLength(html)).toBeLessThan(HTML_BUDGET_BYTES);
      expect(icons).toBeGreaterThan(0);
      expect(icons).toBe(cards.length);
    },
  );

  it('keeps a report of apps with very long names under budget', async () => {
    const apps = Array.from({ length: 3 }, (_, index) =>
      emptySection({
        id: `long_${index}`,
        name: `${'Long name '.repeat(4_000)}${index}`,
        store: 'APP_STORE',
        country: 'us',
      }),
    );
    const { html, text } = await formatBatchEmail(
      { ...batch, totals: { events: 3, apps: 3 }, apps },
      linked,
    );

    expect(Buffer.byteLength(html)).toBeLessThan(HTML_BUDGET_BYTES);
    expect(html).toContain('+3 more apps');
    expect(text).toContain('Long name Long name');
  });

  it('shows fewer lines in html than in text only when the report would not fit', async () => {
    const worst = await formatBatchEmail(worstCaseBatch('owned_apps'), linked);
    const lastRow = 'meditation and sleep tracker keyword 4';
    expect(worst.text).toContain(`${lastRow}  #4 → #12`);
    expect(worst.html).not.toContain(`>${lastRow}<`);
    expect(worst.html).toContain('>meditation and sleep tracker keyword 0<');
    expect(worst.html).toMatch(
      /href="https:\/\/aso\.example\.com\/apps\/app_0\/keywords"[^>]*>See all 25 in AsoBeast<\/a>/,
    );

    const usual = await formatBatchEmail(batch, linked);
    const rankDrops = Array.from({ length: 25 }, (_, index) => ({
      ...alpha.rankDrops[0],
      keyword: { ...dropped.keyword, id: `k${index}`, text: `game ${index}` },
    }));
    const full = await formatBatchEmail(
      { ...batch, apps: [{ ...alpha, rankDrops }] },
      linked,
    );
    expect(usual.html).not.toContain('See all');
    expect(full.html).toContain('>game 4<');
    expect(full.html).not.toContain('>game 5<');
    expect(full.html).toMatch(
      /href="https:\/\/aso\.example\.com\/apps\/a\/keywords"[^>]*>See all 25 in AsoBeast<\/a>/,
    );
  });

  it('links every owned card to its app and the button to the web app', async () => {
    const { html } = await formatBatchEmail(batch, linked);
    for (const id of ['a', 'b']) {
      expect(html).toMatch(
        new RegExp(
          `<a href="https://aso\\.example\\.com/apps/${id}"[^>]*>${id === 'a' ? 'Alpha' : 'Bravo'}</a>`,
        ),
      );
    }
    expect(html).toContain('href="https://aso.example.com/"');
    expect(html).toContain('Open AsoBeast');
  });

  it('counts only the categories the report holds', async () => {
    const { html } = await formatBatchEmail(batch, linked);
    expect(html).toMatch(/>1<\/p><p[^>]*>Rank drops<\/p>/);
    expect(html).not.toMatch(/>Rank improvements</);
  });

  it('never links relatively without a web origin', async () => {
    for (const payload of [batch, competitorBatch]) {
      const { html } = await formatBatchEmail(payload);
      expect(html).not.toMatch(/href="\//);
      expect(html).not.toContain('Open app');
    }
  });

  it('puts the unsubscribe link next to the settings link', async () => {
    const page = 'https://aso.example.com/unsubscribe?alert=ea_1&token=t';
    const { html } = await formatBatchEmail(batch, {
      origin: 'https://aso.example.com',
      unsubscribe: page,
    });
    expect(html).toMatch(
      /Manage email alerts<\/a> · <a href="https:\/\/aso\.example\.com\/unsubscribe\?alert=ea_1&amp;token=t"[^>]*>Unsubscribe<\/a>/,
    );
  });
});

describe('the plain text part of an alert email', () => {
  const page = 'https://aso.example.com/unsubscribe?alert=ea_1&token=t';
  const context = { origin: 'https://aso.example.com', unsubscribe: page };

  it.each([
    ['an instant alert', () => formatEmail(dropped, context)],
    ['a daily update', () => formatBatchEmail(batch, context)],
    ['a competitor watch', () => formatBatchEmail(competitorBatch, context)],
  ])('says why %s was sent and how to stop it', async (_kind, render) => {
    const { text } = await render();
    expect(text).toContain(
      'You received this because this address subscribes to AsoBeast email alerts at aso.example.com.',
    );
    expect(text).toContain(
      'Manage email alerts: https://aso.example.com/settings#email-alerts',
    );
    expect(text.split(`Unsubscribe: ${page}`).length - 1).toBe(1);
  });

  it('names no link without a web origin', async () => {
    const { text } = await formatEmail(dropped);
    expect(text).toContain(
      'You received this because this address subscribes to AsoBeast email alerts.',
    );
    expect(text).not.toContain('Unsubscribe:');
    expect(text).not.toContain('Manage email alerts:');
  });
});

describe('the rating and review events by email', () => {
  it('shows a tile for each kind only when it happened', async () => {
    const email = await formatBatchEmail(
      listingBatch(
        listingSection({
          ratingDrops: [ratingDropped()],
          reviewSpikes: [reviewSpike()],
        }),
        [ratingDropped(), reviewSpike()],
      ),
    );

    expect(email.html).toContain('Rating drops');
    expect(email.html).toContain('Review spikes');
    expect(email.html).toContain('4.44');
  });

  it('names both counts in the preview text', async () => {
    const email = await formatBatchEmail(
      listingBatch(
        listingSection({
          ratingDrops: [ratingDropped()],
          reviewSpikes: [reviewSpike()],
        }),
        [ratingDropped(), reviewSpike()],
      ),
    );

    expect(email.html).toContain('Summary: 1 rating drop · 1 review spike');
  });

  it('counts the store funnel spikes in a tile and in the preview text', async () => {
    const email = await formatBatchEmail(
      listingBatch(listingSection({ funnelSpikes: [funnelSpike()] }), [
        funnelSpike(),
      ]),
    );

    expect(email.html).toContain('Store funnel spikes');
    expect(email.html).toContain('Summary: 1 store funnel spike');
  });

  it('shows neither tile in a batch without them', async () => {
    const email = await formatBatchEmail(batch);

    expect(email.html).not.toContain('Rating drops');
    expect(email.html).not.toContain('Review spikes');
  });

  it('subjects a single rating drop with its sentence', async () => {
    expect((await formatEmail(ratingDropped())).subject).toBe(
      "[asobeast] My App's average rating fell from 4.66 to 4.44 in US over 7 days",
    );
  });
});

describe('the availability events by email', () => {
  it('shows a tile only when an app lost a listing', async () => {
    const lost = await formatBatchEmail(
      listingBatch(listingSection({ availability: [appDelisted()] }), [
        appDelisted(),
      ]),
    );

    expect(lost.html).toContain('Store availability');
    expect(lost.html).toContain('No longer listed in the App Store');
    expect((await formatBatchEmail(batch)).html).not.toContain(
      'Store availability',
    );
  });

  it('names the availability count in the preview text', async () => {
    const lost = await formatBatchEmail(
      listingBatch(
        listingSection({ availability: [appDelisted(), appUnlistedMarket()] }),
        [appDelisted(), appUnlistedMarket()],
      ),
    );

    expect(lost.html).toContain('Summary: 2 availability changes');
  });

  it('lists a competitor delisting under its card', async () => {
    const gone = appUnlistedMarket({ app: rival });
    const email = await formatBatchEmail({
      ...listingBatch(
        listingSection({
          competitors: [
            {
              app: {
                id: 'c',
                name: 'Rival',
                store: 'APP_STORE',
                country: 'us',
              },
              changes: [],
              availability: [gone],
            },
          ],
        }),
        [gone],
      ),
      scope: 'competitors',
    });

    expect(email.text).toContain('Rival');
    expect(email.text).toContain(
      'No longer listed in DE · 12 keywords tracked',
    );
  });
});

describe('the essential alerts sentence', () => {
  const ORIGIN = 'https://aso.example.com';
  const SENTENCE =
    'You are getting this because AsoBeast turns on the essential alerts for new apps.';
  const context = (intro?: boolean) => ({
    origin: ORIGIN,
    unsubscribe: null,
    ...(intro === undefined ? {} : { intro }),
  });

  it('opens a daily update once, under the heading, with a settings link', async () => {
    const email = await formatBatchEmail(batch, context(true));

    expect(email.html.split(SENTENCE)).toHaveLength(2);
    expect(email.html.indexOf(SENTENCE)).toBeGreaterThan(
      email.html.indexOf('Daily app update'),
    );
    expect(email.html).toContain(`${ORIGIN}/settings#email-alerts`);
    const lines = email.text.split('\n');
    expect(lines[0]).toContain('Daily app update');
    expect(lines[1]).toContain(SENTENCE);
  });

  it('opens a single alert the same way', async () => {
    const email = await formatEmail(dropped, context(true));

    expect(email.html).toContain(SENTENCE);
    expect(email.text.split('\n')[1]).toContain(SENTENCE);
  });

  it.each([undefined, false])(
    'leaves it out when intro is %p',
    async (intro) => {
      const email = await formatBatchEmail(batch, context(intro));

      expect(email.html).not.toContain(SENTENCE);
      expect(email.text).not.toContain(SENTENCE);
    },
  );

  it('keeps the largest report under the HTML budget', async () => {
    const email = await formatBatchEmail(
      worstCaseBatch('owned_apps'),
      context(true),
    );

    expect(Buffer.byteLength(email.html)).toBeLessThanOrEqual(
      HTML_BUDGET_BYTES,
    );
  });
});

describe('the top five moves by email', () => {
  it('lists five moves of an app and counts the rest', async () => {
    const rankDrops = Array.from({ length: 28 }, (_, index) => ({
      ...alpha.rankDrops[0],
      keyword: { ...dropped.keyword, id: `m${index}`, text: `move ${index}` },
    }));
    const email = await formatBatchEmail({
      ...batch,
      apps: [{ ...alpha, rankDrops }],
    });

    expect(email.text).toContain('move 4');
    expect(email.text).not.toContain('move 5 ');
    expect(email.text).toContain('and 23 smaller moves');
    expect(email.html).toContain('and 23 smaller moves');
  });
});

describe('the subject of a daily update', () => {
  it('keeps the competitor watch headline', async () => {
    expect((await formatBatchEmail(competitorBatch)).subject).toMatch(
      /^\[asobeast\] Competitor watch: /,
    );
  });

  it('falls back to the headline when nothing leads', async () => {
    const email = await formatBatchEmail({
      ...batch,
      apps: [],
      totals: { events: 0, apps: 0 },
      events: [],
    });

    expect(email.subject).toBe(
      '[asobeast] Daily app update: 0 changes across 0 apps',
    );
  });

  it('never carries a line break or a tab', async () => {
    const quoted = {
      ...negative,
      review: { ...negative.review, text: 'broken\n\tagain' },
    };
    const email = await formatBatchEmail({
      ...batch,
      apps: [{ ...emptySection(alpha.app), negativeReviews: [quoted] }],
      totals: { events: 1, apps: 1 },
      events: [quoted],
    });

    expect(email.subject).not.toMatch(/[\n\t]/);
    expect(email.subject.startsWith('[asobeast] A ')).toBe(true);
  });
});

describe('the time of an instant alert', () => {
  const at = '2026-07-11T08:05:00.000Z';
  const mailTo = (
    reader: AlertEmailContext['reader'],
    payload: AlertPayload = { ...dropped, occurredAt: at },
  ) => formatEmail(payload, { origin: null, unsubscribe: null, reader });

  it.each<[string, AlertEmailContext['reader'], string]>([
    [
      'Warsaw',
      { timeZone: 'Europe/Warsaw', clock: '24h' },
      '11 Jul 2026, 10:05 UTC+2 · Days in UTC',
    ],
    [
      'Warsaw on a 12 hour clock',
      { timeZone: 'Europe/Warsaw', clock: '12h' },
      '11 Jul 2026, 10:05 AM UTC+2 · Days in UTC',
    ],
    [
      'Kathmandu',
      { timeZone: 'Asia/Kathmandu', clock: '24h' },
      '11 Jul 2026, 13:50 UTC+5:45 · Days in UTC',
    ],
    [
      'UTC chosen on a 12 hour clock',
      { timeZone: 'UTC', clock: '12h' },
      '11 Jul 2026, 8:05 AM UTC',
    ],
    [
      'Reykjavik, which keeps UTC all year',
      { timeZone: 'Atlantic/Reykjavik', clock: '24h' },
      '11 Jul 2026, 08:05 UTC',
    ],
    ['nobody known', undefined, '11 Jul 2026, 08:05 UTC'],
  ])('reads for %s', async (_case, reader, expected) => {
    const { html, text } = await mailTo(reader);

    expect(text.split('\n')).toContain(expected);
    expect(html).toContain(`>${expected}<`);
  });

  it('keeps the day of the event in UTC beside a local time', async () => {
    const spike = reviewSpike();
    const { text } = await mailTo(
      { timeZone: 'Pacific/Kiritimati', clock: '24h' },
      { ...spike, date: '2026-07-10', occurredAt: '2026-07-10T23:00:00.000Z' },
    );

    expect(text).toContain('Day: 10 Jul 2026');
    expect(text).toContain('11 Jul 2026, 13:00 UTC+14 · Days in UTC');
  });
});

describe('the days of a report', () => {
  const reader = { timeZone: 'Asia/Tokyo', clock: '12h' } as const;
  const noteIn = (text: string) => text.split('Days in UTC').length - 1;

  it('says once that a batched report counts days in UTC', async () => {
    const forUtc = await formatEmail(batch);
    const forTokyo = await formatEmail(batch, {
      origin: null,
      unsubscribe: null,
      reader,
    });

    expect(noteIn(forUtc.text)).toBe(1);
    expect(noteIn(forUtc.html)).toBe(1);
    expect(forTokyo).toEqual(forUtc);
  });

  it('says it once in the weekly digest, for a reader on UTC too', async () => {
    expect(noteIn((await formatEmail(digest)).text)).toBe(1);
    const { text } = await formatEmail(digest, {
      origin: null,
      unsubscribe: null,
      reader,
    });
    expect(noteIn(text)).toBe(1);
    expect(text).toContain('Window: 6 to 13 Jul 2026');
  });
});
