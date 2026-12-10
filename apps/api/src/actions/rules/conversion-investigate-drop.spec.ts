import { ACTION_ADVISORY_MAX_IMPACT } from '@asobeast/shared';
import type { ActionFunnelDay } from '../action-funnel';
import { actionFingerprint } from '../action-fingerprint';
import { scoreImpact } from '../action-impact';
import { ANCHOR_MAX_DAYS } from '../action-anchors';
import { actionContext, contextApp } from './rule-context.fixture';
import {
  CONVERSION_BASELINE_DAYS,
  CONVERSION_WINDOW_DAYS,
  detectConversionInvestigateDrop,
} from './conversion-investigate-drop';

const THROUGH = '2026-10-13';

const dateBack = (days: number): string =>
  new Date(Date.UTC(2026, 9, 13 - days)).toISOString().slice(0, 10);

const series = (
  before: Partial<ActionFunnelDay>,
  after: Partial<ActionFunnelDay>,
  count = CONVERSION_WINDOW_DAYS + CONVERSION_BASELINE_DAYS,
): ActionFunnelDay[] =>
  Array.from({ length: count }, (_, index) => {
    const back = count - 1 - index;
    const recent = back < CONVERSION_WINDOW_DAYS;
    return {
      date: dateBack(back),
      pageViews: 100,
      gets: 10,
      uniqueImpressions: 500,
      ...(recent ? after : before),
    };
  });

const NOW = new Date('2026-10-14T03:00:00.000Z');

const SUBJECT = {
  rule: 'conversion.investigate_drop' as const,
  appId: 'app_1',
  store: 'APP_STORE' as const,
  country: 'us',
  keywordId: null,
  discriminator: null,
};

const daysBeforeNow = (days: number): string =>
  new Date(NOW.getTime() - days * 86_400_000).toISOString().slice(0, 10);

const anchoredOn = (since: string, evidence: Record<string, unknown>) =>
  new Map([[actionFingerprint(SUBJECT), { since, evidence }]]);

const detectAll = (
  days: ActionFunnelDay[],
  extra: ActionFunnelDay[] = [],
  reporting = true,
  anchors: ReturnType<typeof anchoredOn> = new Map(),
) =>
  detectConversionInvestigateDrop(
    actionContext([
      contextApp({
        funnel: {
          reporting,
          completeThrough: THROUGH,
          days: [...days, ...extra],
          pages: [],
        },
        anchors,
      }),
    ]),
    NOW,
  );

const detect = (days: ActionFunnelDay[], extra: ActionFunnelDay[] = []) =>
  detectAll(days, extra).filter((action) => !action.withheld);

const withheld = (days: ActionFunnelDay[], reporting = true) =>
  detectAll(days, [], reporting).filter((action) => action.withheld);

describe('conversion.investigate_drop', () => {
  it('opens when taps fall while page views hold', () => {
    expect(detect(series({}, { gets: 7 }))).toHaveLength(1);
  });

  it('stays silent just under a fifth', () => {
    expect(detect(series({ gets: 1000 }, { gets: 801 }))).toHaveLength(0);
    expect(detect(series({ gets: 1000 }, { gets: 800 }))).toHaveLength(1);
  });

  it('holds an open action while page views move, so a traffic shift never confirms a fix', () => {
    expect(detect(series({}, { gets: 5, pageViews: 85 }))).toHaveLength(0);
    expect(withheld(series({}, { gets: 5, pageViews: 85 }))).toHaveLength(1);
    expect(withheld(series({}, { gets: 10, pageViews: 80 }))).toHaveLength(1);
    expect(detect(series({}, { gets: 5, pageViews: 90 }))).toHaveLength(1);
  });

  it('reports a fall in the rate while traffic rises', () => {
    const [action] = detectAll(
      series({ pageViews: 1000, gets: 100 }, { pageViews: 1500, gets: 90 }),
    );

    expect(action.withheld).toBeUndefined();
    expect(action.evidence).toMatchObject({
      pageViewConversionBefore: 0.1,
      pageViewConversionAfter: 0.06,
    });
  });

  it('stays silent when traffic rose and the rate held', () => {
    expect(
      detectAll(
        series({ pageViews: 1000, gets: 100 }, { pageViews: 1500, gets: 150 }),
      ),
    ).toEqual([]);
  });

  it('stays silent when traffic doubled and taps rose', () => {
    expect(
      detectAll(
        series({ pageViews: 1000, gets: 100 }, { pageViews: 2000, gets: 130 }),
      ),
    ).toEqual([]);
  });

  it('stays silent when traffic rose and taps a day held', () => {
    expect(
      detectAll(
        series({ pageViews: 1000, gets: 100 }, { pageViews: 1500, gets: 100 }),
      ),
    ).toEqual([]);
  });

  it('holds while product page views fell', () => {
    expect(
      withheld(
        series({ pageViews: 1000, gets: 100 }, { pageViews: 800, gets: 50 }),
      ),
    ).toHaveLength(1);
  });

  it('holds when the recent days had no product page view', () => {
    expect(
      withheld(series({}, { pageViews: 0, gets: 0, uniqueImpressions: 0 })),
    ).toHaveLength(1);
  });

  it('fires at a rate drop of exactly a fifth', () => {
    const at = (gets: number) =>
      detect(series({ pageViews: 1000, gets: 100 }, { pageViews: 1000, gets }));

    expect(at(80)).toHaveLength(1);
    expect(at(81)).toHaveLength(0);
  });

  it('fires at exactly twenty lost taps', () => {
    const lostAt = (lastDayGets: number) =>
      detect(
        series({}, { gets: 7 }).map((day) =>
          day.date === THROUGH ? { ...day, gets: lastDayGets } : day,
        ),
      );

    expect(lostAt(8)).toHaveLength(1);
    expect(lostAt(9)).toHaveLength(0);
  });

  it('holds an open action while the console stops reporting', () => {
    expect(detect(series({}, { gets: 5 }), [])).toHaveLength(1);
    expect(withheld(series({}, { gets: 5 }), false)).toHaveLength(1);
    expect(withheld([], false)).toHaveLength(1);
  });

  it('reads twenty one calendar days and holds while one of them is missing', () => {
    const gap = series({}, { gets: 5 }).filter(
      (day) => day.date !== dateBack(10),
    );

    expect(detect(gap)).toHaveLength(0);
    expect(withheld(gap)).toHaveLength(1);
  });

  it('resolves once taps recover against page views', () => {
    expect(detectAll(series({}, {}))).toEqual([]);
  });

  it('stays silent under twenty lost taps', () => {
    expect(detect(series({ gets: 2 }, { gets: 1 }))).toHaveLength(0);
  });

  it('needs twenty one complete days', () => {
    expect(detect(series({}, { gets: 5 }, 20))).toHaveLength(0);
    expect(withheld(series({}, { gets: 5 }, 20))).toHaveLength(1);
  });

  it('reads only complete days', () => {
    const later = [1, 2, 3].map((offset) => ({
      date: new Date(Date.UTC(2026, 9, 13 + offset)).toISOString().slice(0, 10),
      pageViews: 100,
      gets: 0,
      uniqueImpressions: 500,
    }));

    expect(detect(series({}, {}), later)).toHaveLength(0);
  });

  it('uses one fingerprint per app and home market and carries the evidence', () => {
    const [action] = detect(series({}, { gets: 6 }));

    expect(action).toMatchObject({
      rule: 'conversion.investigate_drop',
      appId: 'app_1',
      store: 'APP_STORE',
      country: 'us',
      keywordId: null,
      discriminator: null,
      evidence: {
        rule: 'conversion.investigate_drop',
        country: 'us',
        windowDays: 7,
        baselineDays: 14,
        completeThrough: THROUGH,
        pageViewsBefore: 100,
        pageViewsAfter: 100,
        getsBefore: 10,
        getsAfter: 6,
        conversionBefore: 0.02,
        conversionAfter: 0.012,
      },
    });
  });

  it('scores reach by the share of taps lost, severity by the fall and confidence by the sample, capped as advisory', () => {
    const [action] = detect(series({}, { gets: 6 }));

    expect(action.terms).toEqual({
      reach: 0.4,
      severity: 0.8,
      confidence: 0.35,
    });
    expect(
      scoreImpact('conversion.investigate_drop', action.terms).impact,
    ).toBeLessThanOrEqual(ACTION_ADVISORY_MAX_IMPACT);
  });

  it('opens nothing without funnel days', () => {
    expect(detect([])).toEqual([]);
  });

  it('holds with the same fingerprint the open action carries', () => {
    const [open] = detect(series({}, { gets: 6 }));
    const [held] = withheld([], false);

    expect(actionFingerprint(held)).toBe(actionFingerprint(open));
  });

  describe('a fall that lasts', () => {
    const STORED = {
      rule: 'conversion.investigate_drop',
      pageViewsBefore: 1000,
      getsBefore: 100,
      conversionBefore: 0.05,
    };
    const low = (overrides: Partial<ActionFunnelDay> = {}, count = 30) =>
      series(
        { pageViews: 1000, gets: 60 },
        { pageViews: 1000, gets: 60, ...overrides },
        count,
      );
    const anchoredFor = (
      days: ActionFunnelDay[],
      since = daysBeforeNow(18),
      reporting = true,
    ) => detectAll(days, [], reporting, anchoredOn(since, STORED));

    it('keeps firing once the baseline is made of low days', () => {
      const [action] = anchoredFor(low());

      expect(action.withheld).toBeUndefined();
      expect(action.evidence).toMatchObject({
        getsBefore: 100,
        pageViewsBefore: 1000,
        conversionBefore: 0.05,
        getsAfter: 60,
        since: daysBeforeNow(18),
      });
    });

    it('stops once taps are back', () => {
      expect(anchoredFor(low({ gets: 85 }))).toEqual([]);
    });

    it('stays quiet once taps are back though the sliding days were higher', () => {
      expect(
        anchoredFor(
          series({ pageViews: 1000, gets: 120 }, { pageViews: 1000, gets: 85 }),
        ),
      ).toEqual([]);
    });

    it('still holds while page views moved against the stored level', () => {
      const [action] = anchoredFor(low({ pageViews: 800 }));

      expect(action.withheld).toBe(true);
    });

    it('still holds without a connection', () => {
      const [action] = anchoredFor(low(), daysBeforeNow(18), false);

      expect(action.withheld).toBe(true);
    });

    it('lets the anchor go after six weeks', () => {
      expect(anchoredFor(low(), daysBeforeNow(ANCHOR_MAX_DAYS + 1))).toEqual(
        [],
      );
      expect(anchoredFor(low(), daysBeforeNow(ANCHOR_MAX_DAYS))).toHaveLength(
        1,
      );
    });

    it('fires from seven recent days when the older days are missing', () => {
      const [action] = anchoredFor(low({}, CONVERSION_WINDOW_DAYS));

      expect(action.withheld).toBeUndefined();
      expect(action.evidence).toMatchObject({ getsBefore: 100, getsAfter: 60 });
    });

    it('judges a stored fall on the exact level it was found at', () => {
      const day = (
        back: number,
        pageViews: number,
        gets: number,
      ): ActionFunnelDay => ({
        date: dateBack(back),
        pageViews,
        gets,
        uniqueImpressions: 500,
      });
      const span = CONVERSION_WINDOW_DAYS + CONVERSION_BASELINE_DAYS;
      const baseline = Array.from(
        { length: CONVERSION_BASELINE_DAYS },
        (_, i) => day(span - 1 - i, i < 4 ? 4 : 3, 3),
      );
      const recent = Array.from({ length: CONVERSION_WINDOW_DAYS }, (_, i) =>
        day(CONVERSION_WINDOW_DAYS - 1 - i, i < 2 ? 4 : 3, i === 0 ? 1 : 0),
      );
      const [found] = detect([...baseline, ...recent]);

      const anchored = detectAll(
        recent,
        [],
        true,
        anchoredOn(
          daysBeforeNow(18),
          found.evidence as Record<string, unknown>,
        ),
      );

      expect(anchored).toHaveLength(1);
      expect(anchored[0].withheld).toBeUndefined();
    });

    it('reads no stored level without page views before', () => {
      expect(
        detectAll(
          low(),
          [],
          true,
          anchoredOn(daysBeforeNow(18), { ...STORED, pageViewsBefore: 0 }),
        ),
      ).toEqual([]);
    });

    it('stamps the first day on a new fall', () => {
      const [action] = detect(series({}, { gets: 6 }));

      expect(action.evidence).toMatchObject({ since: daysBeforeNow(0) });
    });
  });
});
