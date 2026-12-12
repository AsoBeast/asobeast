import type { MeasuredDrop, RatingDrop } from './rating-drop';
import {
  attributedRelease,
  dropRelease,
  fallenMarkets,
  type MarketCapture,
  releaseDayOf,
  releasesSince,
  type VersionCapture,
} from './release-attribution';

const NOW = new Date('2026-11-30T03:10:00.000Z');
const daysAgo = (days: number): Date =>
  new Date(NOW.getTime() - days * 86_400_000);

const capture = (
  days: number,
  version: string | null,
  storeUpdatedAt: Date | null = null,
  ratingAvg: number | null = 4.6,
  ratingCount: number | null = 1200,
): VersionCapture & {
  ratingAvg: number | null;
  ratingCount: number | null;
} => ({
  capturedAt: daysAgo(days),
  version,
  storeUpdatedAt,
  ratingAvg,
  ratingCount,
});

describe('releasesSince', () => {
  it('lists each version newest first with the day it first appeared', () => {
    const releases = releasesSince(
      [
        capture(0, '3.2'),
        capture(3, '3.2'),
        capture(4, '3.1'),
        capture(20, '3.0'),
      ],
      daysAgo(35),
    );
    expect(releases).toEqual([
      { version: '3.2', releasedAt: daysAgo(3) },
      { version: '3.1', releasedAt: daysAgo(4) },
    ]);
  });

  it('prefers the release time the store reports', () => {
    const releases = releasesSince(
      [capture(0, '3.2'), capture(2, '3.2', daysAgo(5)), capture(6, '3.1')],
      daysAgo(35),
    );
    expect(releases[0]).toEqual({ version: '3.2', releasedAt: daysAgo(5) });
  });

  it('dates the oldest captured version only by the store release time', () => {
    expect(
      releasesSince(
        [capture(0, '3.0', daysAgo(12)), capture(9, '3.0')],
        daysAgo(35),
      ),
    ).toEqual([{ version: '3.0', releasedAt: daysAgo(12) }]);
  });

  it('leaves out a release before the window', () => {
    expect(
      releasesSince(
        [capture(0, '3.0', daysAgo(40)), capture(9, '3.0')],
        daysAgo(35),
      ),
    ).toEqual([]);
  });

  it('dates the version live at the start only by the store when older rows lack a version', () => {
    expect(
      releasesSince(
        [capture(0, '3.0'), capture(5, '3.0'), capture(9, null)],
        daysAgo(35),
      ),
    ).toEqual([]);
  });

  it('ignores captures without a version', () => {
    expect(
      releasesSince(
        [capture(0, null), capture(2, '3.1'), capture(5, '3.0')],
        daysAgo(35),
      ),
    ).toEqual([{ version: '3.1', releasedAt: daysAgo(2) }]);
  });
});

describe('attributedRelease', () => {
  const releases = [
    { version: '3.2', releasedAt: daysAgo(3) },
    { version: '3.1', releasedAt: daysAgo(10) },
  ];

  it('names the newest release the drop was not visible before', () => {
    expect(attributedRelease(releases, () => false)?.version).toBe('3.2');
  });

  it('moves to an older release when the drop was visible before the newest', () => {
    const visibleBefore = (releasedAt: Date): boolean =>
      releasedAt.getTime() === daysAgo(3).getTime();
    expect(attributedRelease(releases, visibleBefore)?.version).toBe('3.1');
  });

  it('names nothing when the drop was visible before every release', () => {
    expect(attributedRelease(releases, () => true)).toBeNull();
  });

  it('names nothing without a release', () => {
    expect(attributedRelease([], () => false)).toBeNull();
  });
});

describe('releaseDayOf', () => {
  it('gives the version and the UTC day it shipped', () => {
    expect(
      releaseDayOf({
        version: '3.2',
        releasedAt: new Date('2026-11-26T23:30:00.000Z'),
      }),
    ).toEqual({ version: '3.2', releasedOn: '2026-11-26' });
  });
});

describe('dropRelease', () => {
  const REFERENCE_AT = daysAgo(8);
  const DROP: RatingDrop = {
    from: 4.6,
    to: 4.3,
    fromCount: 1200,
    toCount: 1260,
    fromDate: '2026-11-22',
    toDate: '2026-11-30',
    dropTenths: 3,
    version: '3.2',
  };
  const measured = (drop: RatingDrop = DROP): MeasuredDrop => ({
    drop,
    reference: {
      capturedAt: REFERENCE_AT,
      ratingAvg: 4.6,
      ratingCount: 1200,
      version: '3.1',
    },
  });
  const releasedOn = (
    history: Parameters<typeof dropRelease>[0],
    drop?: RatingDrop,
  ) => {
    const release = dropRelease(history, measured(drop));
    return release ? releaseDayOf(release) : null;
  };
  const HOTFIX: RatingDrop = { ...DROP, version: '3.3' };

  it('names the release when the drop shows only after the release', () => {
    const history = [
      capture(0, '3.2', null, 4.3),
      capture(4, '3.2', null, 4.4),
      capture(6, '3.1', null, 4.6),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history)?.releasedOn).toBe('2026-11-26');
  });

  it('names no release when the rating already fell before the release', () => {
    const history = [
      capture(0, '3.2', null, 4.3),
      capture(4, '3.2', null, 4.4),
      capture(6, '3.1', null, 4.5),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history)).toBeNull();
  });

  it('names no release when the rating fell later on the reference day', () => {
    const history = [
      capture(0, '3.2', null, 4.3),
      capture(4, '3.2', null, 4.4),
      capture(7.6, '3.1', null, 4.5),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history)).toBeNull();
  });

  it('names the release when an earlier dip recovered before the release', () => {
    const history = [
      capture(0, '3.2', null, 4.3),
      capture(4, '3.2', null, 4.4),
      capture(5, '3.1', null, 4.6),
      capture(6, '3.1', null, 4.5),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history)?.releasedOn).toBe('2026-11-26');
  });

  it('ignores a dip captured before the reference', () => {
    const releasedAt = new Date('2026-11-22T01:00:00.000Z');
    const history = [
      capture(0, '3.2', releasedAt, 4.3),
      capture(4, '3.2', releasedAt, 4.4),
      capture(8, '3.1', null, 4.6),
      capture(9, '3.1', null, 4.4),
    ];
    expect(releasedOn(history)?.releasedOn).toBe('2026-11-22');
  });

  it('ignores an earlier dip measured on fewer than 20 ratings', () => {
    const history = [
      capture(0, '3.2', null, 4.3),
      capture(4, '3.2', null, 4.4),
      capture(6, '3.1', null, 4.0, 19),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history)?.releasedOn).toBe('2026-11-26');
  });

  it('names no release when the store dates the release before the window', () => {
    const history = [
      capture(0, '3.2', daysAgo(10), 4.3),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history)).toBeNull();
  });

  it('names no release without a shipped version', () => {
    expect(
      releasedOn([capture(0, '3.1'), capture(8, '3.1')], {
        ...DROP,
        version: null,
      }),
    ).toBeNull();
  });

  it('names the release the drop followed, not a hotfix after it', () => {
    const history = [
      capture(0, '3.3', null, 4.3),
      capture(2, '3.3', null, 4.35),
      capture(3, '3.2', null, 4.45),
      capture(6, '3.1', null, 4.6),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history, HOTFIX)).toEqual({
      version: '3.2',
      releasedOn: '2026-11-27',
    });
  });

  it('names the hotfix when the drop began only after it', () => {
    const history = [
      capture(0, '3.3', null, 4.3),
      capture(2, '3.3', null, 4.5),
      capture(3, '3.2', null, 4.6),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history, HOTFIX)).toEqual({
      version: '3.3',
      releasedOn: '2026-11-28',
    });
  });

  it('names nothing when the drop was visible before every release', () => {
    const history = [
      capture(0, '3.3', null, 4.3),
      capture(2, '3.3', null, 4.4),
      capture(3, '3.2', null, 4.4),
      capture(5, '3.1', null, 4.45),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history, HOTFIX)).toBeNull();
  });

  it('names nothing after a rollback to the reference version', () => {
    const history = [
      capture(0, '3.1', null, 4.3),
      capture(3, '3.2', null, 4.6),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history, { ...DROP, version: null })).toBeNull();
  });

  it('never names the version the reference already showed', () => {
    const releasedAt = new Date('2026-11-22T01:00:00.000Z');
    const history = [
      capture(0, '3.1', releasedAt, 4.3),
      capture(8, '3.1', releasedAt, 4.6),
    ];
    expect(releasedOn(history, { ...DROP, version: '3.1' })).toBeNull();
  });

  it('keeps a release the store dates earlier on the reference day', () => {
    const releasedAt = new Date('2026-11-22T01:00:00.000Z');
    const history = [
      capture(0, '3.2', releasedAt, 4.3),
      capture(4, '3.2', releasedAt, 4.4),
      capture(8, '3.1', null, 4.6),
    ];
    expect(releasedOn(history)).toEqual({
      version: '3.2',
      releasedOn: '2026-11-22',
    });
  });
});

describe('fallenMarkets', () => {
  const WINDOW = { since: daysAgo(8), now: NOW };
  const market = (
    country: string,
    days: number,
    ratingAvg: number | null,
    ratingCount: number | null = 400,
  ): MarketCapture => ({
    country,
    capturedAt: daysAgo(days),
    ratingAvg,
    ratingCount,
  });

  it('lists the markets that fell at least a tenth, the deepest first', () => {
    const fallen = fallenMarkets(
      [
        market('fr', 0, 4.4, 410),
        market('de', 0, 4.1, 520),
        market('gb', 0, 4.58),
        market('fr', 8, 4.6),
        market('de', 8, 4.5),
        market('gb', 8, 4.6),
      ],
      WINDOW,
    );
    expect(fallen).toEqual([
      { country: 'de', from: 4.5, to: 4.1, ratingCount: 520 },
      { country: 'fr', from: 4.6, to: 4.4, ratingCount: 410 },
    ]);
  });

  it('compares the latest capture with the first one since the start', () => {
    const fallen = fallenMarkets(
      [market('de', 0, 4.2), market('de', 6, 4.3), market('de', 9, 4.9)],
      WINDOW,
    );
    expect(fallen).toEqual([
      { country: 'de', from: 4.3, to: 4.2, ratingCount: 400 },
    ]);
  });

  it('leaves out a market first read after the start of the days compared', () => {
    expect(
      fallenMarkets(
        [market('gb', 1, 4.6), market('gb', 0, 4.2), market('fr', 7, 4.6)],
        WINDOW,
      ),
    ).toEqual([]);
    expect(
      fallenMarkets([market('fr', 6, 4.6), market('fr', 0, 4.2)], WINDOW),
    ).toEqual([{ country: 'fr', from: 4.6, to: 4.2, ratingCount: 400 }]);
  });

  it('leaves out a market under 20 ratings at either end', () => {
    expect(
      fallenMarkets(
        [
          market('de', 0, 4.1, 19),
          market('de', 8, 4.5),
          market('fr', 0, 4.1),
          market('fr', 8, 4.5, 19),
        ],
        WINDOW,
      ),
    ).toEqual([]);
  });

  it('leaves out a market with a single capture since the start', () => {
    expect(fallenMarkets([market('de', 0, 4.1)], WINDOW)).toEqual([]);
  });

  it('leaves out a market whose latest reading is older than two days', () => {
    expect(
      fallenMarkets([market('de', 3, 4.1), market('de', 8, 4.5)], WINDOW),
    ).toEqual([]);
  });

  it('lists at most the five deepest falls', () => {
    const countries = ['at', 'be', 'ch', 'de', 'es', 'fr'];
    const fallen = fallenMarkets(
      countries.flatMap((country, index) => [
        market(country, 8, 4.8),
        market(country, 0, 4.6 - index * 0.1),
      ]),
      WINDOW,
    );
    expect(fallen.map((row) => row.country)).toEqual([
      'fr',
      'es',
      'de',
      'ch',
      'be',
    ]);
  });

  it('skips captures without a rating', () => {
    expect(
      fallenMarkets(
        [market('de', 0, null), market('de', 2, 4.2), market('de', 8, 4.5)],
        WINDOW,
      ),
    ).toEqual([{ country: 'de', from: 4.5, to: 4.2, ratingCount: 400 }]);
  });
});
