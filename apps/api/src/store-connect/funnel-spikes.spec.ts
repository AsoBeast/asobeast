import { addUtcDays } from '@asobeast/shared';
import {
  spikeRuns,
  spikesOn,
  startingSpikes,
  type FunnelSeriesDay,
  type SpikeSeries,
} from './funnel-spikes';

const DAY = '2026-11-20';
const LONG_AGO = '2025-01-01';

const before = (days: number): string => addUtcDays(DAY, -days);
const after = (days: number): string => addUtcDays(DAY, days);

const day = (counts: Partial<FunnelSeriesDay>): FunnelSeriesDay => ({
  browse: 0,
  gets: 0,
  activity: 0,
  ...counts,
});

type Counts = Partial<FunnelSeriesDay>;

interface SeriesSetup {
  usual?: (back: number) => Counts | null;
  baselineDays?: number;
  days?: Record<string, Counts>;
  country?: string | null;
  firstDate?: string;
}

function series({
  usual = () => ({}),
  baselineDays = 120,
  days = {},
  country = null,
  firstDate = LONG_AGO,
}: SeriesSetup): SpikeSeries {
  const counts = new Map<string, FunnelSeriesDay>();
  for (let back = baselineDays; back >= 1; back -= 1) {
    const known = usual(back);
    if (known) counts.set(before(back), day(known));
  }
  for (const [date, known] of Object.entries(days))
    counts.set(date, day(known));
  return { days: counts, reported: new Set(counts.keys()), firstDate, country };
}

const signalsOn = (setup: SeriesSetup, counts: Counts) =>
  spikesOn(series({ ...setup, days: { [DAY]: counts } }), DAY).map(
    ({ signal }) => signal,
  );

describe('spikesOn', () => {
  it('finds a spike on an app with no usual browse', () => {
    expect(
      spikesOn(series({ days: { [DAY]: { browse: 1658 } } }), DAY),
    ).toEqual([{ signal: 'browse', value: 1658, usual: 0 }]);
  });

  it.each([
    ['ignores a small count', { browse: 0 }, { browse: 49 }, { browse: 50 }],
    [
      'needs twice the usual level',
      { browse: 1000 },
      { browse: 1999 },
      { browse: 2000 },
    ],
  ])('%s', (_name, usual, quiet, loud) => {
    expect(signalsOn({ usual: () => usual }, quiet)).toEqual([]);
    expect(signalsOn({ usual: () => usual }, loud)).toEqual(['browse']);
  });

  it('needs the score', () => {
    const usual = (back: number) => ({ gets: back % 2 === 0 ? 10 : 30 });

    expect(signalsOn({ usual }, { gets: 45 })).toEqual([]);
    expect(signalsOn({ usual }, { gets: 85 })).toEqual(['install']);
  });

  it('leaves a steady small app room to vary', () => {
    const usual = () => ({ gets: 15 });

    expect(signalsOn({ usual }, { gets: 30 })).toEqual([]);
    expect(signalsOn({ usual }, { gets: 31 })).toEqual(['install']);
  });

  it('ignores a few installs', () => {
    expect(signalsOn({}, { gets: 19 })).toEqual([]);
    expect(signalsOn({}, { gets: 20 })).toEqual(['install']);
  });

  it('needs 21 reported days', () => {
    expect(signalsOn({ baselineDays: 20 }, { browse: 1658 })).toEqual([]);
    expect(signalsOn({ baselineDays: 21 }, { browse: 1658 })).toEqual([
      'browse',
    ]);
  });

  it('leaves gap days out of the baseline', () => {
    const usual = (back: number) => {
      if (back <= 7) return null;
      return { browse: back <= 17 ? 100 : 200 };
    };

    expect(
      spikesOn(
        series({ usual, baselineDays: 28, days: { [DAY]: { browse: 400 } } }),
        DAY,
      ),
    ).toEqual([{ signal: 'browse', value: 400, usual: 200 }]);
  });

  it('counts a reported day without that country as zero', () => {
    const everyMarket = series({ baselineDays: 28 });
    const country = series({
      usual: (back) => (back <= 3 ? { browse: 40 } : null),
      days: { [DAY]: { browse: 60 } },
    });

    expect(
      spikesOn({ ...country, reported: everyMarket.reported }, DAY),
    ).toEqual([{ signal: 'browse', value: 60, usual: 0 }]);
  });

  it('has no browse signal where the store reports none', () => {
    expect(
      signalsOn({ usual: () => ({ browse: null }) }, { browse: null }),
    ).toEqual([]);
  });

  it('does not judge a day that was not reported', () => {
    expect(spikesOn(series({}), DAY)).toEqual([]);
  });

  describe('of a new country', () => {
    const brazil: SeriesSetup = { country: 'br', firstDate: before(90) };

    it('needs 20 of its first activity', () => {
      expect(signalsOn(brazil, { activity: 19 })).toEqual([]);
      expect(
        spikesOn(series({ ...brazil, days: { [DAY]: { activity: 20 } } }), DAY),
      ).toEqual([{ signal: 'newMarket', value: 20, usual: 0 }]);
    });

    it('needs 90 quiet days', () => {
      const activeBefore = (days: number) => (back: number) => ({
        activity: back === days ? 1 : 0,
      });

      expect(
        signalsOn({ ...brazil, usual: activeBefore(90) }, { activity: 20 }),
      ).toEqual([]);
      expect(
        signalsOn({ ...brazil, usual: activeBefore(91) }, { activity: 20 }),
      ).toEqual(['newMarket']);
    });

    it('needs 90 days of history', () => {
      expect(
        signalsOn({ ...brazil, firstDate: before(89) }, { activity: 20 }),
      ).toEqual([]);
    });

    it('does not take a silent console for a quiet country', () => {
      expect(
        signalsOn({ ...brazil, usual: () => null }, { activity: 20 }),
      ).toEqual([]);
    });

    it('is never every market', () => {
      expect(signalsOn({ ...brazil, country: null }, { activity: 20 })).toEqual(
        [],
      );
    });

    it('counts its first day as new, never as a jump from none', () => {
      expect(
        spikesOn(
          series({
            ...brazil,
            days: { [DAY]: { browse: 50, gets: 20, activity: 50 } },
          }),
          DAY,
        ),
      ).toEqual([{ signal: 'newMarket', value: 50, usual: 0 }]);
    });

    it('waits for 28 days after its first day before judging a jump', () => {
      const openedFor = (days: number, jumpOn: number) =>
        series({
          ...brazil,
          days: Object.fromEntries(
            Array.from({ length: days + 1 }, (_, ahead) => [
              after(ahead),
              ahead === jumpOn
                ? { browse: 600, activity: 600 }
                : { browse: 50, activity: 50 },
            ]),
          ),
        });

      expect(spikesOn(openedFor(1, 1), after(1))).toEqual([]);
      expect(spikesOn(openedFor(27, 27), after(27))).toEqual([]);
      expect(spikesOn(openedFor(28, 28), after(28))).toEqual([
        { signal: 'browse', value: 600, usual: 50 },
      ]);
    });
  });
});

const quietAfter: Record<string, Counts> = Object.fromEntries(
  Array.from({ length: 21 }, (_, ahead) => [after(ahead), {}]),
);

describe('spikeRuns', () => {
  const runs = (
    days: Record<string, Counts>,
    from = DAY,
    through = after(20),
  ) => spikeRuns(series({ days: { ...quietAfter, ...days } }), from, through);

  it('joins two days in a row and names the higher one', () => {
    expect(
      runs({ [DAY]: { browse: 1658 }, [after(1)]: { browse: 18612 } }),
    ).toEqual([
      {
        signal: 'browse',
        from: DAY,
        to: after(1),
        peak: { date: after(1), value: 18612 },
        usual: 0,
      },
    ]);
  });

  it('keeps the earlier of two equal peaks', () => {
    const [run] = runs({ [DAY]: { browse: 900 }, [after(1)]: { browse: 900 } });

    expect(run.peak.date).toBe(DAY);
  });

  it('joins days 7 apart and splits days 8 apart', () => {
    const spansOf = (apart: number) =>
      runs({ [DAY]: { browse: 900 }, [after(apart)]: { browse: 900 } }).map(
        ({ from, to }) => [from, to],
      );

    expect(spansOf(7)).toEqual([[DAY, after(7)]]);
    expect(spansOf(8)).toEqual([
      [after(8), after(8)],
      [DAY, DAY],
    ]);
  });

  it('starts a run on its real first day, up to 7 days before the range', () => {
    const days = { [DAY]: { browse: 900 }, [after(2)]: { browse: 900 } };

    expect(runs(days, after(2))).toMatchObject([{ from: DAY, to: after(2) }]);
    expect(runs(days, after(3))).toEqual([]);
  });

  it('names the same first day of a long run whatever the range', () => {
    const twoWeeks = Object.fromEntries(
      Array.from({ length: 14 }, (_, ahead) => [
        after(ahead),
        { browse: 4000 - ahead },
      ]),
    );

    expect(runs(twoWeeks, after(13))).toEqual(runs(twoWeeks));
    expect(runs(twoWeeks)).toMatchObject([
      { from: DAY, to: after(13), peak: { date: DAY, value: 4000 } },
    ]);
  });

  it('answers nothing after the last judged day', () => {
    expect(runs({ [after(5)]: { browse: 900 } }, DAY, after(4))).toEqual([]);
  });

  it('shows a new country as one new market run', () => {
    const opened = { browse: 50, gets: 20, activity: 50 };

    expect(
      spikeRuns(
        series({
          country: 'br',
          firstDate: before(90),
          days: Object.fromEntries(
            Array.from({ length: 21 }, (_, ahead) => [after(ahead), opened]),
          ),
        }),
        DAY,
        after(20),
      ),
    ).toEqual([
      {
        signal: 'newMarket',
        from: DAY,
        to: DAY,
        peak: { date: DAY, value: 50 },
        usual: 0,
      },
    ]);
  });

  it('answers each signal on its own, newest first', () => {
    expect(
      runs({ [DAY]: { browse: 900 }, [after(3)]: { gets: 90 } }).map(
        ({ signal, from }) => [signal, from],
      ),
    ).toEqual([
      ['install', after(3)],
      ['browse', DAY],
    ]);
  });
});

describe('startingSpikes', () => {
  const market = (country: string | null, days: Record<string, Counts>) =>
    series({ country, days: { ...quietAfter, ...days } });
  const startsOn = (scopes: SpikeSeries[], date: string) =>
    startingSpikes(scopes, date).map(({ signal, country }) => [
      signal,
      country,
    ]);

  it('names every scope that spikes on the day', () => {
    expect(
      startsOn(
        [
          market(null, { [DAY]: { browse: 900 } }),
          market('de', { [DAY]: { browse: 800 } }),
        ],
        DAY,
      ),
    ).toEqual([
      ['browse', null],
      ['browse', 'de'],
    ]);
  });

  it.each([
    [3, []],
    [7, []],
    [8, [['browse', 'de']]],
  ])('judges Germany %i days after the total', (days, starts) => {
    const date = after(days);

    expect(
      startsOn(
        [
          market(null, { [DAY]: { browse: 900 } }),
          market('de', { [date]: { browse: 800 } }),
        ],
        date,
      ),
    ).toEqual(starts);
  });

  it('starts installs on their own after a browse spike', () => {
    expect(
      startsOn(
        [market(null, { [DAY]: { browse: 900 }, [after(3)]: { gets: 90 } })],
        after(3),
      ),
    ).toEqual([['install', null]]);
  });

  it('lets a new country leave a home market spike two days later alone', () => {
    const steady = (counts: Counts, jump: Counts = counts) =>
      Object.fromEntries(
        Array.from({ length: 21 }, (_, ahead) => [
          after(ahead),
          ahead === 2 ? jump : counts,
        ]),
      );
    const usual = () => ({ browse: 60, gets: 40, activity: 60 });
    const scopes = [
      series({
        usual,
        days: steady(
          { browse: 110, gets: 60, activity: 110 },
          { browse: 450, gets: 60, activity: 450 },
        ),
      }),
      series({
        country: 'us',
        usual,
        days: steady(
          { browse: 60, gets: 40, activity: 60 },
          { browse: 400, gets: 40, activity: 400 },
        ),
      }),
      series({
        country: 'br',
        firstDate: before(90),
        days: steady({ browse: 50, gets: 20, activity: 50 }),
      }),
    ];

    expect(startsOn(scopes, DAY)).toEqual([['newMarket', 'br']]);
    expect(startsOn(scopes, after(1))).toEqual([]);
    expect(startsOn(scopes, after(2))).toEqual([
      ['browse', null],
      ['browse', 'us'],
    ]);
  });

  it('answers new countries on consecutive days', () => {
    const scopes = [
      market('br', { [DAY]: { activity: 24 } }),
      market('fr', { [after(1)]: { activity: 24 } }),
    ];

    expect(startsOn(scopes, DAY)).toEqual([['newMarket', 'br']]);
    expect(startsOn(scopes, after(1))).toEqual([['newMarket', 'fr']]);
  });
});
