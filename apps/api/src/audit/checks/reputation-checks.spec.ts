import {
  appStoreContext,
  competitor,
  daysAgo,
  FIXTURE_NOW,
  playContext,
  reviewsFrom,
} from '../audit-context.fixture';
import { AuditReview, DAY_MS } from '../audit-scoring';
import { ratingChecks } from './reputation-checks';

const checkOf = (checks: ReturnType<typeof ratingChecks>, id: string) =>
  checks.find((item) => item.id === id);

const competitorsWith = (counts: number[]) =>
  counts.map((ratingCount, index) =>
    competitor({ id: `c${index}`, ratingCount }),
  );

describe('ratings-volume', () => {
  it('passes 341 ratings against a competitor median of 300', () => {
    const checks = ratingChecks(
      playContext({
        ratingAvg: 4.19,
        ratingCount: 341,
        competitors: competitorsWith([120, 300, 900]),
      }),
    );

    expect(checkOf(checks, 'ratings-volume')).toMatchObject({
      score: 10,
      source: 'competitors',
      detail: 'You have 341 ratings; the median competitor has 300.',
    });
  });

  it.each([
    [0.19, 2],
    [0.2, 4],
    [0.49, 4],
    [0.5, 7],
    [0.99, 7],
    [1, 10],
  ])('scores a ratio of %s to the median as %i', (ratio, score) => {
    const checks = ratingChecks(
      appStoreContext({
        ratingAvg: 4.5,
        ratingCount: ratio * 1000,
        competitors: competitorsWith([1000, 1000]),
      }),
    );

    expect(checkOf(checks, 'ratings-volume')?.score).toBe(score);
  });

  it('falls back to an absolute scale without two benchmarked competitors, and says so', () => {
    const checks = ratingChecks(
      appStoreContext({
        ratingAvg: 4.5,
        ratingCount: 1000,
        competitors: competitorsWith([500]),
      }),
    );

    expect(checkOf(checks, 'ratings-volume')).toMatchObject({
      score: 5,
      source: 'store',
      detail:
        'You have 1,000 ratings. Add competitors to compare against your category.',
    });
  });
  it('groups the digits of a large count and of its competitor median', () => {
    const checks = ratingChecks(
      appStoreContext({
        ratingAvg: 4.68104,
        ratingCount: 30853,
        competitors: competitorsWith([250000, 406854]),
      }),
    );
    const sentence =
      'You have 30,853 ratings; the median competitor has 328,427.';

    expect(checkOf(checks, 'ratings-volume')).toMatchObject({
      detail: sentence,
      advice: { fix: sentence },
    });
  });

  it('keeps one decimal of a median that falls between two counts', () => {
    const checks = ratingChecks(
      appStoreContext({
        ratingAvg: 4.5,
        ratingCount: 100,
        competitors: competitorsWith([1000, 2001]),
      }),
    );

    expect(checkOf(checks, 'ratings-volume')?.detail).toBe(
      'You have 100 ratings; the median competitor has 1,500.5.',
    );
  });

  it('groups the digits of a large count without competitors', () => {
    const checks = ratingChecks(
      appStoreContext({ ratingAvg: 4.5, ratingCount: 30853 }),
    );

    expect(checkOf(checks, 'ratings-volume')?.detail).toBe(
      'You have 30,853 ratings. Add competitors to compare against your category.',
    );
  });

  it('leaves the volume unanswered without a rating count', () => {
    const checks = ratingChecks(appStoreContext());

    expect(checkOf(checks, 'ratings-volume')).toMatchObject({
      score: null,
      unlock: null,
    });
  });
});

describe('ratings-recent', () => {
  it('waits for 5 reviews from the last 30 days', () => {
    const checks = ratingChecks(
      appStoreContext({ reviews: reviewsFrom(FIXTURE_NOW, [5, 5, 4, 4]) }),
    );

    expect(checkOf(checks, 'ratings-recent')).toMatchObject({
      score: null,
      unlock: {
        kind: 'reviews',
        label: 'Needs 5 reviews from the last 30 days',
      },
    });
  });

  it.each([
    [[5, 5, 4, 4, 4], 10],
    [[5, 4, 4, 4, 3], 7],
    [[4, 4, 3, 3, 2], 4],
    [[2, 2, 2, 1, 1], 1],
  ])('scores %j recent reviews as %i', (scores, score) => {
    const checks = ratingChecks(
      appStoreContext({ reviews: reviewsFrom(FIXTURE_NOW, scores) }),
    );

    expect(checkOf(checks, 'ratings-recent')?.score).toBe(score);
  });

  it('scores the unrounded mean against the bands', () => {
    const checks = ratingChecks(
      appStoreContext({
        reviews: reviewsFrom(FIXTURE_NOW, [5, 5, 4, 4, 4, 4, 4, 4]),
      }),
    );

    expect(checkOf(checks, 'ratings-recent')?.score).toBe(7);
  });

  it('ignores reviews older than 30 days', () => {
    const old = reviewsFrom(
      new Date(FIXTURE_NOW.getTime() - 40 * DAY_MS),
      [5, 5, 5, 5, 5],
    );

    expect(
      checkOf(ratingChecks(appStoreContext({ reviews: old })), 'ratings-recent')
        ?.score,
    ).toBeNull();
  });

  it.each([
    ['Minecraft: Dream it', 'this game crashed', 'crashed'],
    ['Nova Launcher', 'nova launcher freezes', 'freezes'],
    ['Cloud Sync', 'sync fails', 'fails'],
  ])('never calls the subject of %s its problem', (title, text, theme) => {
    const checks = ratingChecks(
      appStoreContext({
        title,
        ratingAvg: 3.2,
        reviews: reviewsFrom(FIXTURE_NOW, [1, 1, 2, 5, 5], text),
      }),
    );
    const detail = checkOf(checks, 'ratings-recent')?.detail;

    expect(detail).toContain(theme);
    expect(checkOf(checks, 'ratings-average')?.advice?.fix).toContain(
      'read the reviews that mention',
    );
  });

  it('names no theme when the low reviews only name the app', () => {
    const checks = ratingChecks(
      appStoreContext({
        title: 'Nova Launcher',
        ratingAvg: 3.2,
        reviews: reviewsFrom(FIXTURE_NOW, [1, 1, 2, 5, 5], 'nova game'),
      }),
    );

    expect(checkOf(checks, 'ratings-recent')?.detail).not.toContain('comes up');
    expect(checkOf(checks, 'ratings-average')?.advice?.fix).toMatch(
      /success moment\.$/,
    );
  });

  it('names a theme mentioned in at least 3 negative reviews', () => {
    const reviews = [
      ...reviewsFrom(FIXTURE_NOW, [1, 1, 2], 'The ads are everywhere'),
      ...reviewsFrom(FIXTURE_NOW, [5, 5], 'Great game'),
    ];

    expect(
      checkOf(ratingChecks(appStoreContext({ reviews })), 'ratings-recent')
        ?.detail,
    ).toContain('“ads” comes up in 3 of them');
  });
  it('writes a single review and a single rating in the singular', () => {
    const checks = ratingChecks(
      appStoreContext({
        ratingCount: 1,
        reviews: reviewsFrom(FIXTURE_NOW, [5], 'Great game'),
      }),
    );

    expect(checkOf(checks, 'ratings-recent')?.detail).toBe(
      'Only 1 review in the last 30 days.',
    );
    expect(checkOf(checks, 'ratings-volume')?.detail).toBe(
      'You have 1 rating. Add competitors to compare against your category.',
    );
  });

  it('groups the digits of a large review count', () => {
    const reviews = reviewsFrom(FIXTURE_NOW, Array<number>(1200).fill(5));

    expect(
      checkOf(ratingChecks(appStoreContext({ reviews })), 'ratings-recent')
        ?.detail,
    ).toBe('Reviews from the last 30 days average 5 across 1,200.');
  });
});

describe('ratings-current-version', () => {
  it.each([
    [-0.1, 10],
    [-0.3, 6],
    [-0.4, 2],
  ])('scores a current version delta of %s as %i', (delta, score) => {
    const checks = ratingChecks(
      appStoreContext({
        ratingAvg: 4.5,
        ratingCount: 1000,
        facts: {
          currentVersionScore: 4.5 + delta,
          currentVersionReviews: 20,
        },
      }),
    );

    expect(checkOf(checks, 'ratings-current-version')?.score).toBe(score);
  });

  it.each([
    [4.5, 4.2, 6],
    [4.5, 4.36, 6],
  ])(
    'scores an overall %s against a current %s without float noise',
    (ratingAvg, currentVersionScore, score) => {
      const checks = ratingChecks(
        appStoreContext({
          ratingAvg,
          ratingCount: 1000,
          facts: { currentVersionScore, currentVersionReviews: 20 },
        }),
      );

      expect(checkOf(checks, 'ratings-current-version')?.score).toBe(score);
    },
  );

  it('omits the current version check below 5 current version reviews', () => {
    const checks = ratingChecks(
      appStoreContext({
        ratingAvg: 4.5,
        facts: { currentVersionScore: 3.5, currentVersionReviews: 4 },
      }),
    );

    expect(checkOf(checks, 'ratings-current-version')).toBeUndefined();
  });

  it('omits the current version check on Google Play', () => {
    const checks = ratingChecks(
      playContext({
        ratingAvg: 4.5,
        facts: { currentVersionScore: 3.5, currentVersionReviews: 40 },
      }),
    );

    expect(checkOf(checks, 'ratings-current-version')).toBeUndefined();
  });
  it('rounds both ratings of the current version sentence', () => {
    const checks = ratingChecks(
      appStoreContext({
        ratingAvg: 4.68104,
        ratingCount: 1000,
        facts: { currentVersionScore: 4.45, currentVersionReviews: 20 },
      }),
    );
    const sentence = 'This version averages 4.45 against 4.68 overall.';

    expect(checkOf(checks, 'ratings-current-version')).toMatchObject({
      detail: sentence,
      advice: { fix: sentence },
    });
  });
});

describe('ratings-responses', () => {
  const negative = (replied: boolean, checked = true): AuditReview => ({
    score: 2,
    title: null,
    text: 'Crashes on start',
    reviewedAt: daysAgo(10),
    repliedAt: replied ? daysAgo(9) : null,
    replyCheckedAt: checked ? daysAgo(1) : null,
  });

  it('is omitted with fewer than 5 negative reviews of known reply state', () => {
    const reviews = [
      negative(true),
      negative(true),
      negative(true),
      negative(true),
      negative(true, false),
    ];

    expect(
      ratingChecks(playContext({ reviews })).map((item) => item.id),
    ).not.toContain('ratings-responses');
  });

  it.each([
    [1, 1],
    [2, 4],
    [4, 4],
    [5, 7],
    [7, 7],
    [8, 10],
  ])('scores %i replies out of 10 as %i', (replied, score) => {
    const reviews = Array.from({ length: 10 }, (_, index) =>
      negative(index < replied),
    );

    expect(
      checkOf(ratingChecks(playContext({ reviews })), 'ratings-responses')
        ?.score,
    ).toBe(score);
  });

  it('ignores reviews outside the 90 day window', () => {
    const reviews = Array.from({ length: 10 }, () => ({
      ...negative(true),
      reviewedAt: daysAgo(120),
    }));

    expect(
      ratingChecks(playContext({ reviews })).map((item) => item.id),
    ).not.toContain('ratings-responses');
  });

  it('is never listed on the App Store', () => {
    const reviews = Array.from({ length: 10 }, () => negative(false));

    expect(
      ratingChecks(appStoreContext({ reviews })).map((item) => item.id),
    ).not.toContain('ratings-responses');
  });
});
