import { newMeasuredRatingDrop } from '../../apps/rating-drop';
import { dropRelease, releasesSince } from '../../apps/release-attribution';
import type { ActionContextApp, ActionReview } from '../action-context';
import { scoreImpact } from '../action-impact';
import {
  detectReviewsInvestigateRatingDecline,
  reviewsInvestigateRatingDeclineDetector,
} from './reviews-investigate-rating-decline';
import { detectReviewsInvestigateTheme } from './reviews-investigate-theme';
import { actionContext, contextApp } from './rule-context.fixture';
import { actionFingerprint } from '../action-fingerprint';
import { ANCHOR_MAX_DAYS } from '../action-anchors';

const NOW = new Date('2026-07-30T03:00:00.000Z');
const DAY_MS = 86_400_000;

let sequence = 0;

const review = (
  score: number,
  daysAgo: number | null,
  overrides: Partial<ActionReview> = {},
): ActionReview => ({
  id: `rev_${(sequence += 1)}`,
  score,
  title: null,
  text: 'fine',
  version: '4.2.0',
  reviewedAt:
    daysAgo === null ? null : new Date(NOW.getTime() - daysAgo * DAY_MS),
  repliedAt: null,
  replyCheckedAt: null,
  ...overrides,
});

const reviews = (scores: number[], daysAgo: number): ActionReview[] =>
  scores.map((score, index) => review(score, daysAgo + index * 0.1));

const spread = (
  scores: number[],
  fromDaysAgo: number,
  toDaysAgo: number,
): ActionReview[] =>
  scores.map((score, index) =>
    review(
      score,
      scores.length === 1
        ? fromDaysAgo
        : fromDaysAgo -
            ((fromDaysAgo - toDaysAgo) * index) / (scores.length - 1),
    ),
  );

const BASELINE = [5, 5, 5, 4, 4, 4];
const RECENT = [5, 4, 4, 4, 4, 4, 2, 1];

const app = (
  recent: number[] = RECENT,
  baseline: number[] = BASELINE,
  overrides: Partial<ActionContextApp> = {},
): ActionContextApp =>
  contextApp({
    reviews: [...reviews(recent, 1), ...spread(baseline, 34, 15)],
    latestVersion: '4.2.0',
    ...overrides,
  });

const detect = (apps: ActionContextApp[]) =>
  detectReviewsInvestigateRatingDecline(actionContext(apps), NOW);

describe('reviews.investigate_rating_decline', () => {
  beforeEach(() => {
    sequence = 0;
  });

  it('fires when recent scores fell against the baseline', () => {
    const [detection] = detect([app()]);

    expect(detection).toEqual({
      rule: 'reviews.investigate_rating_decline',
      appId: 'app_1',
      store: 'APP_STORE',
      country: 'us',
      keywordId: null,
      discriminator: null,
      terms: { reach: 0.4, severity: 2 / 3, confidence: 0.3 },
      evidence: {
        rule: 'reviews.investigate_rating_decline',
        recentAverage: 3.5,
        baselineAverage: 4.5,
        drop: 1,
        recentReviews: 8,
        baselineReviews: 6,
        recentDays: 14,
        baselineDays: 21,
        latestVersion: '4.2.0',
        negativeShare: 0.25,
        sampleReviewIds: ['rev_7', 'rev_8'],
        since: '2026-07-30',
      },
    });
    expect(scoreImpact(detection.rule, detection.terms)).toEqual({
      impact: 47,
      priority: 'medium',
    });
    expect(reviewsInvestigateRatingDeclineDetector.rule).toBe(
      'reviews.investigate_rating_decline',
    );
  });

  it('fires at exactly the minimum drop', () => {
    const [detection] = detect([app([4, 4, 4, 4, 4, 4, 4, 4])]);

    expect(detection.evidence).toMatchObject({ drop: 0.5 });
  });

  it('stays silent just below the minimum drop', () => {
    expect(detect([app([4, 4, 4, 4, 4, 4, 4, 3], [5, 5, 4, 4, 4, 4])])).toEqual(
      [],
    );
  });

  it('holds the decline with four recent reviews', () => {
    const detections = detect([app([2, 2, 1, 1])]);

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      withheld: true,
      terms: { reach: 0, severity: 0, confidence: 0 },
    });
    expect(detections[0].evidence).toMatchObject({
      recentReviews: 4,
      baselineReviews: 6,
      sampleReviewIds: [],
      latestVersion: '4.2.0',
    });
  });

  it('holds the decline with four baseline reviews', () => {
    const detections = detect([app(RECENT, [5, 5, 5, 5])]);

    expect(detections).toHaveLength(1);
    expect(detections[0].withheld).toBe(true);
    expect(detections[0].evidence).toMatchObject({ baselineReviews: 4 });
  });

  it('holds the decline of an app with no reviews at all', () => {
    const detections = detect([contextApp()]);

    expect(detections).toHaveLength(1);
    expect(detections[0].withheld).toBe(true);
    expect(detections[0].evidence).toMatchObject({
      recentReviews: 0,
      baselineReviews: 0,
    });
  });

  it('holds a decline whose baseline reviews cover three days', () => {
    const imported = contextApp({
      reviews: [
        ...spread(
          Array.from({ length: 319 }, (_, index) => (index % 9 < 8 ? 3 : 2)),
          13.9,
          0.1,
        ),
        ...spread(
          Array.from({ length: 131 }, (_, index) => (index % 4 === 0 ? 5 : 4)),
          16,
          14.1,
        ),
      ],
      latestVersion: '4.2.0',
    });
    const [held] = detect([imported]);
    const [live] = detect([app()]);

    expect(held.withheld).toBe(true);
    expect(held.evidence).toMatchObject({ baselineReviews: 131 });
    expect(actionFingerprint(held)).toBe(actionFingerprint(live));
  });

  it('judges a baseline that spans exactly seven days', () => {
    const [detection] = detect([
      contextApp({
        reviews: [...reviews(RECENT, 1), ...spread(BASELINE, 21.5, 14.5)],
        latestVersion: '4.2.0',
      }),
    ]);

    expect(detection.withheld).toBeUndefined();
  });

  it('holds a baseline that spans six days', () => {
    const [detection] = detect([
      contextApp({
        reviews: [...reviews(RECENT, 1), ...spread(BASELINE, 20.5, 14.5)],
        latestVersion: '4.2.0',
      }),
    ]);

    expect(detection.withheld).toBe(true);
  });

  it('judges the decline with five reviews on each side', () => {
    const [live] = detect([app([3, 3, 3, 3, 3], [5, 5, 5, 5, 5])]);
    const [held] = detect([app([2, 2, 1, 1])]);

    expect(live.withheld).toBeUndefined();
    expect(live.evidence).toMatchObject({ drop: 2 });
    expect(actionFingerprint(held)).toBe(actionFingerprint(live));
  });

  it('keeps the five most recent negative reviews as samples', () => {
    const [detection] = detect([app([1, 1, 2, 1, 2, 1, 2, 5])]);

    expect(detection.evidence).toMatchObject({
      negativeShare: 0.88,
      sampleReviewIds: ['rev_1', 'rev_2', 'rev_3', 'rev_4', 'rev_5'],
    });
  });

  it('ignores reviews without a date', () => {
    const undated = app();
    undated.reviews.push(...Array.from({ length: 10 }, () => review(5, null)));

    const [detection] = detect([undated]);

    expect(detection.evidence).toMatchObject({
      recentReviews: 8,
      baselineReviews: 6,
    });
  });

  it('opens nothing when the spread of thin samples explains the drop', () => {
    expect(
      detect([
        app([5, 1, 1, 1, 1, 4, 1, 1], [5, 1, 1, 5, 1, 1, 5, 1, 1, 5, 1, 3]),
      ]),
    ).toEqual([]);
  });

  describe('a recent window read more densely than the baseline', () => {
    const flood = (capturedDaysAgo: number) =>
      contextApp({
        reviews: [
          ...Array.from({ length: 450 }, (_, index) =>
            review(index % 2 === 0 ? 2 : 3, 13 * (index / 450)),
          ),
          ...spread([3, 4, 3, 4, 3, 4, 3, 4], 34, 15),
        ],
        reviewsCapturedSince: new Date(
          NOW.getTime() - capturedDaysAgo * DAY_MS,
        ),
      });

    it('holds the decline while reviews were captured for less than both windows', () => {
      const [detection] = detect([flood(34)]);

      expect(detection).toMatchObject({
        withheld: true,
        evidence: { recentReviews: 450, baselineReviews: 8 },
      });
    });

    it('opens the decline once reviews were captured through both windows', () => {
      const [detection] = detect([flood(35)]);

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).toMatchObject({
        recentReviews: 450,
        baselineReviews: 8,
      });
    });

    it('opens the decline while the recent window is at most eight times as dense', () => {
      const [detection] = detect([
        contextApp({
          reviews: [
            ...Array.from({ length: 40 }, (_, index) =>
              review(index % 2 === 0 ? 2 : 3, 13 * (index / 40)),
            ),
            ...spread([3, 4, 3, 4, 3, 4, 3, 4], 34, 15),
          ],
          reviewsCapturedSince: new Date(NOW.getTime() - 34 * DAY_MS),
        }),
      ]);

      expect(detection.withheld).toBeUndefined();
    });
  });

  it('withholds the decline while a review theme explains it', () => {
    const crash = { text: 'crashes on launch every time' };
    const themed = app(RECENT, BASELINE, {
      previousVersion: '4.1.0',
      reviews: [
        review(1, 1, crash),
        review(1, 1.1, crash),
        review(2, 1.2, crash),
        ...reviews([4, 3, 3, 3, 3], 2),
        review(1, 29, { version: '4.1.0', text: 'too many adverts' }),
        ...spread([5, 5, 5, 5, 5], 28, 15).map((item) => ({
          ...item,
          version: '4.1.0',
        })),
      ],
    });
    const context = actionContext([themed]);

    expect(detectReviewsInvestigateTheme(context, NOW)).not.toEqual([]);
    const [detection] = detectReviewsInvestigateRatingDecline(context, NOW);
    expect(detection.withheld).toBe(true);
  });

  it('keeps the decline live while a stored theme is only held', () => {
    const context = actionContext([
      app(RECENT, BASELINE, {
        previousVersion: '4.1.0',
        storedThemes: new Set(['crashes~4.2.0']),
      }),
    ]);

    expect(
      detectReviewsInvestigateTheme(context, NOW).map(
        (theme) => theme.withheld,
      ),
    ).toEqual([true]);
    const [detection] = detectReviewsInvestigateRatingDecline(context, NOW);
    expect(detection.withheld).toBeUndefined();
  });

  describe('release and markets', () => {
    const daysBefore = (days: number): Date =>
      new Date(NOW.getTime() - days * DAY_MS);

    it('names a release inside the window with its low star share', () => {
      const [detection] = detect([
        app(RECENT, BASELINE, {
          releases: [{ version: '4.2.0', releasedAt: daysBefore(10) }],
        }),
      ]);
      expect(detection.evidence).toMatchObject({
        release: { version: '4.2.0', releasedOn: '2026-07-20', lowShare: 0.25 },
      });
    });

    it('names no release that shipped before the window', () => {
      const [detection] = detect([
        app(RECENT, BASELINE, {
          releases: [{ version: '4.2.0', releasedAt: daysBefore(15) }],
        }),
      ]);
      expect(detection.evidence).not.toHaveProperty('release');
    });

    it('names a release from last week the drop was not visible before', () => {
      const [detection] = detect([
        app(RECENT, BASELINE, {
          releases: [{ version: '4.3.0', releasedAt: daysBefore(7) }],
        }),
      ]);
      expect(detection.evidence).toMatchObject({
        release: { version: '4.3.0', releasedOn: '2026-07-23', lowShare: null },
      });
    });

    it('skips a release the drop was already visible before', () => {
      const [detection] = detect([
        app(RECENT, BASELINE, {
          releases: [
            { version: '4.3.0', releasedAt: daysBefore(0.5) },
            { version: '4.2.0', releasedAt: daysBefore(10) },
          ],
        }),
      ]);
      expect(detection.evidence).toMatchObject({
        release: { version: '4.2.0', releasedOn: '2026-07-20' },
      });
    });

    const lowAfter = (version: string, days: number[]) =>
      days.map((daysAgo) => review(1, daysAgo, { version }));

    it('names no release when a few low reviews came before it', () => {
      const [detection] = detect([
        contextApp({
          reviews: [
            ...lowAfter('1.0', [13, 12, 11, 10]),
            ...lowAfter('2.0', [5, 3, 1]),
            ...spread(BASELINE, 34, 15),
          ],
          latestVersion: '2.0',
          releases: [{ version: '2.0', releasedAt: daysBefore(6) }],
        }),
      ]);

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).not.toHaveProperty('release');
    });

    it('names no older release when the newest cannot be judged', () => {
      const [detection] = detect([
        contextApp({
          reviews: [
            ...[12, 11, 10].map((daysAgo) =>
              review(5, daysAgo, { version: '2.0' }),
            ),
            ...[5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5].map((daysAgo, index) =>
              review(index % 2 === 0 ? 1 : 2, daysAgo, { version: '3.0' }),
            ),
            ...spread(BASELINE, 34, 15),
          ],
          latestVersion: '3.0',
          releases: [
            { version: '3.0', releasedAt: daysBefore(6) },
            { version: '2.0', releasedAt: daysBefore(13) },
          ],
        }),
      ]);

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).not.toHaveProperty('release');
    });

    it('names no release without one', () => {
      const [detection] = detect([app()]);
      expect(detection.evidence).not.toHaveProperty('release');
      expect(detection.evidence).not.toHaveProperty('markets');
    });

    it('lists the App Store markets whose rating fell since the window began', () => {
      const [detection] = detect([
        app(RECENT, BASELINE, {
          marketRatings: [
            {
              country: 'de',
              capturedAt: daysBefore(13),
              ratingAvg: 4.6,
              ratingCount: 300,
            },
            {
              country: 'de',
              capturedAt: daysBefore(0),
              ratingAvg: 4.2,
              ratingCount: 320,
            },
            {
              country: 'fr',
              capturedAt: daysBefore(13),
              ratingAvg: 4.6,
              ratingCount: 300,
            },
            {
              country: 'fr',
              capturedAt: daysBefore(0),
              ratingAvg: 4.6,
              ratingCount: 320,
            },
          ],
        }),
      ]);
      expect(detection.evidence).toMatchObject({
        markets: [{ country: 'de', from: 4.6, to: 4.2, ratingCount: 320 }],
      });
    });

    it('lists no markets on Google Play', () => {
      const [detection] = detect([
        app(RECENT, BASELINE, {
          store: 'GOOGLE_PLAY',
          releases: [{ version: '4.2.0', releasedAt: daysBefore(10) }],
          marketRatings: [
            {
              country: 'de',
              capturedAt: daysBefore(13),
              ratingAvg: 4.6,
              ratingCount: 300,
            },
            {
              country: 'de',
              capturedAt: daysBefore(0),
              ratingAvg: 4.2,
              ratingCount: 320,
            },
          ],
        }),
      ]);
      expect(detection.evidence).not.toHaveProperty('markets');
      expect(detection.evidence).toHaveProperty('release');
    });

    it('names the release the rating drop alert names for the same history', () => {
      const homeSnapshot = (
        days: number,
        version: string,
        ratingAvg: number,
      ) => ({
        capturedAt: daysBefore(days),
        version,
        ratingAvg,
        ratingCount: 1200,
        storeUpdatedAt: null,
      });
      const history = [
        homeSnapshot(0, '3.0', 4.3),
        homeSnapshot(1, '3.0', 4.35),
        homeSnapshot(2, '3.0', 4.4),
        homeSnapshot(3, '2.0', 4.45),
        homeSnapshot(4, '2.0', 4.5),
        homeSnapshot(6, '2.0', 4.6),
        homeSnapshot(7, '1.0', 4.6),
        homeSnapshot(8, '1.0', 4.6),
      ];
      const measured = newMeasuredRatingDrop(history);
      expect(measured).not.toBeNull();
      const alerted = measured ? dropRelease(history, measured) : null;
      expect(alerted).not.toBeNull();

      const [detection] = detect([
        contextApp({
          reviews: [
            ...reviews([5, 5, 5, 5, 5], 8),
            ...reviews([2, 1, 2, 1, 2], 3),
            ...spread(BASELINE, 34, 15),
          ],
          latestVersion: '3.0',
          releases: releasesSince(history, new Date(0)),
        }),
      ]);

      expect(alerted?.version).toBe('2.0');
      expect(detection.evidence).toMatchObject({
        release: { version: '2.0' },
      });
    });

    it('keeps the fingerprint whatever the release and markets say', () => {
      const [plain] = detect([app()]);
      const [attributed] = detect([
        app(RECENT, BASELINE, {
          releases: [{ version: '4.2.0', releasedAt: daysBefore(10) }],
        }),
      ]);
      expect(actionFingerprint(attributed)).toBe(actionFingerprint(plain));
    });
  });

  describe('a decline that lasts', () => {
    const SUBJECT = {
      rule: 'reviews.investigate_rating_decline' as const,
      appId: 'app_1',
      store: 'APP_STORE' as const,
      country: 'us',
      keywordId: null,
      discriminator: null,
    };
    const STORED = {
      rule: 'reviews.investigate_rating_decline',
      baselineAverage: 4.3,
      baselineReviews: 12,
      drop: 1.4,
    };
    const daily = (score: (daysAgo: number) => number, days = 35) =>
      Array.from({ length: days }, (_, index) =>
        review(score(index + 0.5), index + 0.5),
      );
    const low = (daysAgo: number) => (Math.floor(daysAgo) % 10 === 0 ? 2 : 3);
    const since = (days: number) =>
      new Date(NOW.getTime() - days * DAY_MS).toISOString().slice(0, 10);
    const anchoredFor = (
      appReviews: ActionReview[],
      sinceDay = since(20),
      evidence: Record<string, unknown> = STORED,
    ) =>
      detect([
        contextApp({
          reviews: appReviews,
          latestVersion: '4.2.0',
          anchors: new Map([
            [actionFingerprint(SUBJECT), { since: sinceDay, evidence }],
          ]),
        }),
      ]);

    it('keeps firing once the baseline holds the low reviews', () => {
      const [detection] = anchoredFor(daily(low));

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).toMatchObject({
        baselineAverage: 4.3,
        baselineReviews: 12,
        recentReviews: 14,
        since: since(20),
      });
    });

    it("reads nothing from a held row's placeholder", () => {
      expect(
        anchoredFor(daily(low), since(20), {
          ...STORED,
          baselineAverage: 0,
          drop: 0,
        }),
      ).toEqual([]);
    });

    it('stops once the average is back within half a star', () => {
      expect(anchoredFor(daily(() => 4))).toEqual([]);
    });

    it('stays quiet once the average is back though the sliding reviews were higher', () => {
      const recovered = (daysAgo: number) => {
        const slot = Math.floor(daysAgo) % 5;
        if (daysAgo < 14) return slot < 3 ? 4 : 3;
        return slot === 0 ? 4 : 5;
      };

      expect(
        anchoredFor(daily(recovered), since(20), {
          ...STORED,
          baselineAverage: 4,
        }),
      ).toEqual([]);
    });

    it('judges by the sliding reviews when the stored level is a placeholder', () => {
      const fell = (daysAgo: number) => (daysAgo < 14 ? 3 : 5);

      expect(
        anchoredFor(daily(fell), since(20), {
          ...STORED,
          baselineAverage: 0,
          drop: 0,
        }),
      ).toHaveLength(1);
    });

    it('holds a stored level while the earlier reviews span under a week', () => {
      const short = daily(low).filter((item, index) => index < 17);
      const [detection] = anchoredFor(short);

      expect(detection.withheld).toBe(true);
    });

    it('still judges from the stored level with few earlier reviews over a week', () => {
      const sparse = daily(low).filter(
        (item, index) => index < 14 || index === 15 || index === 24,
      );
      const [detection] = anchoredFor(sparse);

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).toMatchObject({ baselineAverage: 4.3 });
    });

    it('holds with fewer than five recent reviews', () => {
      const thin = daily(low).filter((item, index) => index >= 14 || index < 4);
      const [detection] = anchoredFor(thin);

      expect(detection.withheld).toBe(true);
    });

    it('lets the anchor go after six weeks', () => {
      expect(anchoredFor(daily(low), since(ANCHOR_MAX_DAYS + 1))).toEqual([]);
      expect(anchoredFor(daily(low), since(ANCHOR_MAX_DAYS))).toHaveLength(1);
    });

    it('stamps the first day on a new decline', () => {
      const [detection] = detect([app()]);

      expect(detection.evidence).toMatchObject({ since: since(0) });
    });
  });
});
