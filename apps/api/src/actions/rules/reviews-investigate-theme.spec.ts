import { ReviewsInvestigateThemeEvidence } from '@asobeast/shared';
import type {
  ActionContext,
  ActionContextApp,
  ActionReview,
} from '../action-context';
import {
  detectReviewsInvestigateTheme,
  REVIEW_THEME_MAX_PER_APP,
  REVIEW_THEME_MAX_SAMPLES,
  REVIEW_THEME_MIN_MENTIONS,
  REVIEW_THEME_MIN_VERSION_REVIEWS,
  REVIEW_THEME_WINDOW_DAYS,
  reviewsInvestigateThemeDetector,
} from './reviews-investigate-theme';
import { actionFingerprint } from '../action-fingerprint';
import { NO_TERMS } from '../action-impact';
import { actionContext, contextApp } from './rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

let sequence = 0;

const review = (
  version: string | null,
  score: number,
  text: string,
  overrides: Partial<ActionReview> = {},
): ActionReview => ({
  id: `rev_${(sequence += 1)}`,
  score,
  title: null,
  text,
  version,
  reviewedAt: new Date(NOW.getTime() - 86_400_000),
  repliedAt: null,
  replyCheckedAt: null,
  ...overrides,
});

const CURRENT = '4.2.0';
const PREVIOUS = '4.1.0';

const steadyPrevious = (count = 3): ActionReview[] =>
  Array.from({ length: count }, () =>
    review(PREVIOUS, 5, 'nice planner, works well'),
  );

const versionReviews = (
  version: string,
  text: string,
  mentions: number,
  total: number,
): ActionReview[] => [
  ...Array.from({ length: mentions }, () => review(version, 1, text)),
  ...Array.from({ length: total - mentions }, () =>
    review(version, 5, 'nice planner, works well'),
  ),
];

const defaultReviews = (): ActionReview[] => [
  review(CURRENT, 1, 'crashes on launch every single time'),
  review(CURRENT, 1, 'it crashes on launch after the update'),
  review(CURRENT, 2, 'crashes on launch when I open my budget'),
  review(CURRENT, 5, 'still love this planner'),
  review(CURRENT, 4, 'good planner overall'),
  review(PREVIOUS, 1, 'too many adverts in the free plan'),
  review(PREVIOUS, 2, 'adverts everywhere now'),
  ...steadyPrevious(),
];

const app = (overrides: Partial<ActionContextApp> = {}): ActionContextApp =>
  contextApp({
    reviews: defaultReviews(),
    latestVersion: CURRENT,
    previousVersion: PREVIOUS,
    ...overrides,
  });

const context = (apps: ActionContextApp[]): ActionContext =>
  actionContext(apps);

const themes = (
  detections: ReturnType<typeof detectReviewsInvestigateTheme>,
): string[] =>
  detections.map(
    (detection) =>
      (detection.evidence as ReviewsInvestigateThemeEvidence).theme,
  );

describe('reviews.investigate_theme', () => {
  it('registers for its rule', () => {
    expect(reviewsInvestigateThemeDetector.rule).toBe(
      'reviews.investigate_theme',
    );
  });

  it('returns nothing for an empty context', () => {
    expect(detectReviewsInvestigateTheme(context([]), NOW)).toEqual([]);
  });

  it('fires on a theme new to the latest version', () => {
    const detections = detectReviewsInvestigateTheme(context([app()]), NOW);

    expect(detections.length).toBeGreaterThan(0);
    expect(themes(detections)).toContain('crashes on launch');
    expect(detections[0]).toMatchObject({
      rule: 'reviews.investigate_theme',
      appId: 'app_1',
      keywordId: null,
    });
  });

  const complaining = (text: string, name = 'Nova Launcher') =>
    app({
      name,
      reviews: [
        ...versionReviews(CURRENT, text, 4, 8),
        ...versionReviews(PREVIOUS, 'nice planner', 0, 8),
      ],
    });

  it('never opens a theme that only names the app or its kind', () => {
    for (const text of ['nova', 'game', 'nova launcher', 'games']) {
      expect(
        detectReviewsInvestigateTheme(context([complaining(text)]), NOW),
      ).toEqual([]);
    }
  });

  it('keeps a complaint whole when it begins with the app or its kind', () => {
    expect(
      themes(
        detectReviewsInvestigateTheme(
          context([complaining('game crashes')]),
          NOW,
        ),
      ),
    ).toEqual(['game crashes']);
    expect(
      themes(
        detectReviewsInvestigateTheme(
          context([complaining('sync fails', 'Cloud Sync')]),
          NOW,
        ),
      ),
    ).toEqual(['sync fails']);
  });

  it('lets go of a stored theme that only names the app', () => {
    const waiting = (theme: string) =>
      detectReviewsInvestigateTheme(
        context([
          app({
            name: 'Nova Launcher',
            reviews: versionReviews(CURRENT, 'fine', 0, 2),
            storedThemes: new Set([`${theme}~${CURRENT}`]),
          }),
        ]),
        NOW,
      );

    expect(themes(waiting('crashes'))).toEqual(['crashes']);
    expect(waiting('nova')).toEqual([]);
  });

  it('discriminates by theme and version so a later return is a new action', () => {
    const detections = detectReviewsInvestigateTheme(context([app()]), NOW);
    const crash = detections.find(
      (detection) =>
        (detection.evidence as ReviewsInvestigateThemeEvidence).theme ===
        'crashes on launch',
    );

    expect(crash?.discriminator).toBe(`crashes on launch~${CURRENT}`);
  });

  it('samples only the reviews the theme was mined from', () => {
    const counted = [
      review(CURRENT, 1, 'crashes on launch every single time'),
      review(CURRENT, 1, 'it crashes on launch after the update'),
      review(CURRENT, 2, 'crashes on launch when I open my budget'),
    ];
    const across = review(CURRENT, 1, 'launch takes ages', {
      title: 'It crashes on',
    });
    const inside = review(CURRENT, 1, 'recrashes on launchpad screen');
    const detections = detectReviewsInvestigateTheme(
      context([
        app({
          reviews: [
            ...counted,
            across,
            inside,
            review(CURRENT, 5, 'still love this planner'),
            review(PREVIOUS, 1, 'too many adverts in the free plan'),
            ...steadyPrevious(4),
          ],
        }),
      ]),
      NOW,
    );
    const evidence = detections.find(
      (detection) =>
        (detection.evidence as ReviewsInvestigateThemeEvidence).theme ===
        'crashes on launch',
    )?.evidence as ReviewsInvestigateThemeEvidence;

    expect(evidence.mentions).toBe(3);
    expect(evidence.sampleReviewIds).toEqual(counted.map(({ id }) => id));
  });

  it('carries review ids and never review bodies', () => {
    const detections = detectReviewsInvestigateTheme(context([app()]), NOW);
    const evidence = detections.find(
      (detection) =>
        (detection.evidence as ReviewsInvestigateThemeEvidence).theme ===
        'crashes on launch',
    )?.evidence as ReviewsInvestigateThemeEvidence;

    expect(evidence).toMatchObject({
      version: CURRENT,
      previousVersion: PREVIOUS,
      mentions: 3,
      previousMentions: 0,
      negativeReviews: 3,
      totalReviews: 5,
      previousTotalReviews: 5,
    });
    expect(evidence.sampleReviewIds.length).toBeLessThanOrEqual(
      REVIEW_THEME_MAX_SAMPLES,
    );
    expect(JSON.stringify(evidence)).not.toContain('crashes on launch every');
  });

  it('stays silent without a previous version to compare against', () => {
    expect(
      detectReviewsInvestigateTheme(
        context([app({ previousVersion: null })]),
        NOW,
      ),
    ).toEqual([]);
    expect(
      detectReviewsInvestigateTheme(
        context([app({ latestVersion: null })]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('fires when the previous version had no negative reviews at all', () => {
    const [detection] = detectReviewsInvestigateTheme(
      context([
        app({
          reviews: [
            ...defaultReviews().filter((item) => item.version === CURRENT),
            ...steadyPrevious(REVIEW_THEME_MIN_VERSION_REVIEWS),
          ],
        }),
      ]),
      NOW,
    );

    expect(detection.withheld).toBeUndefined();
    expect(detection.evidence).toMatchObject({
      mentions: 3,
      previousMentions: 0,
      previousShare: 0,
      previousTotalReviews: REVIEW_THEME_MIN_VERSION_REVIEWS,
    });
  });

  it('stays silent below the minimum reviews for the current version', () => {
    const thin = defaultReviews().filter(
      (item, index) => item.version !== CURRENT || index < 3,
    );

    expect(
      detectReviewsInvestigateTheme(context([app({ reviews: thin })]), NOW),
    ).toEqual([]);
    expect(REVIEW_THEME_MIN_VERSION_REVIEWS).toBe(5);
  });

  it('ignores a theme that was already there in the previous version', () => {
    const stable: ActionReview[] = [
      review(CURRENT, 1, 'too many adverts here'),
      review(CURRENT, 1, 'too many adverts always'),
      review(CURRENT, 2, 'too many adverts today'),
      review(CURRENT, 5, 'fine planner'),
      review(CURRENT, 4, 'good planner'),
      review(PREVIOUS, 1, 'too many adverts here'),
      review(PREVIOUS, 1, 'too many adverts always'),
      review(PREVIOUS, 2, 'too many adverts today'),
    ];

    expect(
      themes(
        detectReviewsInvestigateTheme(context([app({ reviews: stable })]), NOW),
      ),
    ).not.toContain('too many adverts');
  });

  it('needs at least the minimum mentions', () => {
    const sparse: ActionReview[] = [
      review(CURRENT, 1, 'battery drain problem'),
      review(CURRENT, 1, 'battery drain problem'),
      review(CURRENT, 5, 'great planner'),
      review(CURRENT, 4, 'great planner too'),
      review(CURRENT, 4, 'nice planner as well'),
      review(PREVIOUS, 1, 'adverts everywhere'),
      ...steadyPrevious(4),
    ];

    expect(
      themes(
        detectReviewsInvestigateTheme(context([app({ reviews: sparse })]), NOW),
      ),
    ).not.toContain('battery drain problem');
    expect(REVIEW_THEME_MIN_MENTIONS).toBe(3);
  });

  const fourComplaints = (): ActionReview[] => [
    ...[
      'crashes on launch',
      'sync fails',
      'login broken',
      'battery drain',
    ].flatMap((complaint) =>
      Array.from({ length: 3 }, () => review(CURRENT, 1, complaint)),
    ),
    review(CURRENT, 5, 'still love this planner'),
    review(CURRENT, 4, 'good planner overall'),
    review(PREVIOUS, 1, 'too many adverts in the free plan'),
    ...steadyPrevious(4),
  ];

  it('stays silent when the share fell though the count rose', () => {
    const reviews = [
      ...versionReviews(PREVIOUS, 'crashes on launch', 2, 5),
      ...versionReviews(CURRENT, 'crashes on launch', 5, 40),
    ];

    expect(
      detectReviewsInvestigateTheme(context([app({ reviews })]), NOW),
    ).toEqual([]);
  });

  it('fires when the share doubled and rose by a tenth', () => {
    const reviews = [
      ...versionReviews(PREVIOUS, 'crashes on launch', 1, 20),
      ...versionReviews(CURRENT, 'crashes on launch', 6, 20),
    ];

    const [detection] = detectReviewsInvestigateTheme(
      context([app({ reviews })]),
      NOW,
    );

    expect(detection.withheld).toBeUndefined();
    expect(detection.evidence).toMatchObject({
      theme: 'crashes on launch',
      mentions: 6,
      previousMentions: 1,
      share: 0.3,
      previousShare: 0.05,
    });
  });

  it('needs the rise to be at least a tenth of the reviews', () => {
    const reviews = [
      ...versionReviews(PREVIOUS, 'crashes on launch', 1, 100),
      ...versionReviews(CURRENT, 'crashes on launch', 3, 100),
    ];

    expect(
      detectReviewsInvestigateTheme(context([app({ reviews })]), NOW),
    ).toEqual([]);
  });

  it('fires at a rise of exactly a tenth of the reviews', () => {
    const reviews = [
      ...versionReviews(PREVIOUS, 'crashes on launch', 1, 20),
      ...versionReviews(CURRENT, 'crashes on launch', 3, 20),
    ];

    expect(
      themes(detectReviewsInvestigateTheme(context([app({ reviews })]), NOW)),
    ).toEqual(['crashes on launch']);
  });

  it('reports a large theme though its share is small', () => {
    const reviews = [
      ...versionReviews(PREVIOUS, 'crashes on launch', 2, 400),
      ...versionReviews(CURRENT, 'crashes on launch', 30, 400),
    ];

    expect(
      themes(detectReviewsInvestigateTheme(context([app({ reviews })]), NOW)),
    ).toEqual(['crashes on launch']);
  });

  it('needs five reviews of the previous version', () => {
    const reviews = [
      ...versionReviews(PREVIOUS, 'too many adverts', 1, 4),
      ...versionReviews(CURRENT, 'crashes on launch', 6, 20),
    ];

    expect(
      detectReviewsInvestigateTheme(context([app({ reviews })]), NOW),
    ).toEqual([]);
  });

  const oneComplaint = (): ActionReview[] => [
    ...versionReviews(PREVIOUS, 'too many adverts', 1, 6),
    ...versionReviews(CURRENT, 'it crashes on launch sadly', 5, 10),
  ];

  it('reports one theme for one complaint', () => {
    expect(
      themes(
        detectReviewsInvestigateTheme(
          context([app({ reviews: oneComplaint() })]),
          NOW,
        ),
      ),
    ).toEqual(['crashes on launch']);
  });

  it('keeps the theme its open action names', () => {
    const reviews = oneComplaint();
    const [detection] = detectReviewsInvestigateTheme(
      context([app({ reviews })]),
      NOW,
    );
    const crashes = { ...detection, discriminator: `crashes~${CURRENT}` };

    expect(
      themes(
        detectReviewsInvestigateTheme(
          context([
            app({
              reviews,
              heldCappedFingerprints: new Set([actionFingerprint(crashes)]),
              storedThemes: new Set([`crashes~${CURRENT}`]),
            }),
          ]),
          NOW,
        ),
      ),
    ).toEqual(['crashes']);
  });

  it('keeps the theme a done action names once its slot is free', () => {
    expect(
      themes(
        detectReviewsInvestigateTheme(
          context([
            app({
              reviews: oneComplaint(),
              storedThemes: new Set([`crashes~${CURRENT}`]),
            }),
          ]),
          NOW,
        ),
      ),
    ).toEqual(['crashes']);
  });

  it('holds the stored themes of the version while a sample is short', () => {
    const shortSamples: Array<[ActionReview[], [number, number]]> = [
      [
        [
          ...versionReviews(PREVIOUS, 'too many adverts', 1, 4),
          ...versionReviews(CURRENT, 'crashes on launch', 6, 20),
        ],
        [20, 4],
      ],
      [
        [
          ...versionReviews(PREVIOUS, 'too many adverts', 1, 6),
          ...versionReviews(CURRENT, 'crashes on launch', 4, 4),
        ],
        [4, 6],
      ],
    ];

    for (const [reviews, samples] of shortSamples) {
      const detections = detectReviewsInvestigateTheme(
        context([
          app({
            reviews,
            storedThemes: new Set([
              `crashes on launch~${CURRENT}`,
              `too many adverts~${PREVIOUS}`,
            ]),
          }),
        ]),
        NOW,
      );

      expect(
        detections.map((detection) => [
          detection.discriminator,
          detection.withheld,
          detection.terms,
        ]),
      ).toEqual([[`crashes on launch~${CURRENT}`, true, NO_TERMS]]);
      const evidence = detections[0]
        .evidence as ReviewsInvestigateThemeEvidence;
      expect([evidence.totalReviews, evidence.previousTotalReviews]).toEqual(
        samples,
      );
    }
  });

  it('still reports two complaints in different reviews', () => {
    const reviews = [
      ...versionReviews(PREVIOUS, 'too many adverts', 1, 6),
      ...versionReviews(CURRENT, 'crashes on launch', 5, 15),
      ...versionReviews(CURRENT, 'login broken', 5, 5),
    ];

    expect(
      themes(
        detectReviewsInvestigateTheme(context([app({ reviews })]), NOW),
      ).sort(),
    ).toEqual(['crashes on launch', 'login broken']);
  });

  it('emits at most three themes per app per run', () => {
    expect(
      detectReviewsInvestigateTheme(context([app()]), NOW).filter(
        (detection) => !detection.withheld,
      ).length,
    ).toBeLessThanOrEqual(REVIEW_THEME_MAX_PER_APP);
  });

  it('withholds the themes past the per-app cap instead of dropping them', () => {
    const reviews = fourComplaints();

    const detections = detectReviewsInvestigateTheme(
      context([app({ reviews })]),
      NOW,
    );

    expect(detections.length).toBeGreaterThan(REVIEW_THEME_MAX_PER_APP);
    expect(detections.filter((detection) => !detection.withheld)).toHaveLength(
      REVIEW_THEME_MAX_PER_APP,
    );
    expect(
      detections
        .slice(REVIEW_THEME_MAX_PER_APP)
        .every((detection) => detection.withheld),
    ).toBe(true);
  });

  it('keeps an open theme in its slot when a stronger one appears', () => {
    const reviews = fourComplaints();
    const open = detectReviewsInvestigateTheme(
      context([app({ reviews })]),
      NOW,
    );
    const weakest = open.at(-1);
    if (!weakest?.withheld) throw new Error('the fixture overflows the cap');
    const themeOf = (detection: { discriminator: string | null }) =>
      detection.discriminator;

    const detections = detectReviewsInvestigateTheme(
      context([
        app({
          reviews,
          heldCappedFingerprints: new Set([actionFingerprint(weakest)]),
        }),
      ]),
      NOW,
    );

    const kept = detections.filter((detection) => !detection.withheld);
    expect(kept).toHaveLength(REVIEW_THEME_MAX_PER_APP);
    expect(kept.map(themeOf)).toEqual([
      themeOf(weakest),
      ...open.slice(0, REVIEW_THEME_MAX_PER_APP - 1).map(themeOf),
    ]);
    expect(
      detections.filter((detection) => detection.withheld).map(themeOf),
    ).toContain(themeOf(open[REVIEW_THEME_MAX_PER_APP - 1]));
  });

  it('ignores reviews older than the window', () => {
    const stale = defaultReviews().map((item) => ({
      ...item,
      reviewedAt: new Date(
        NOW.getTime() - (REVIEW_THEME_WINDOW_DAYS + 1) * 86_400_000,
      ),
    }));

    expect(
      detectReviewsInvestigateTheme(context([app({ reviews: stale })]), NOW),
    ).toEqual([]);
  });

  it('handles reviews with no version by treating them as unversioned', () => {
    const unversioned = defaultReviews().map((item) =>
      item.version === CURRENT ? { ...item, version: null } : item,
    );

    expect(
      detectReviewsInvestigateTheme(
        context([app({ reviews: unversioned })]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('handles non-ascii review text without crashing', () => {
    const international: ActionReview[] = [
      review(CURRENT, 1, 'アプリ 起動 できない 毎回'),
      review(CURRENT, 1, 'アプリ 起動 できない ずっと'),
      review(CURRENT, 2, 'アプリ 起動 できない 今日'),
      review(CURRENT, 5, 'とても 便利 です'),
      review(CURRENT, 4, 'まあまあ 便利 です'),
      review(PREVIOUS, 1, '広告 が 多い'),
    ];

    expect(() =>
      detectReviewsInvestigateTheme(
        context([app({ reviews: international })]),
        NOW,
      ),
    ).not.toThrow();
  });

  it('stays silent with no reviews at all', () => {
    expect(
      detectReviewsInvestigateTheme(context([app({ reviews: [] })]), NOW),
    ).toEqual([]);
  });
});
