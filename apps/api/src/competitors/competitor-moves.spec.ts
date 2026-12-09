import { addUtcDays } from '@asobeast/shared';
import {
  competitorMoves,
  MovesCompetitor,
  MovesKeyword,
  VersionEventRow,
} from './competitor-moves';
import { DepthCheck } from './competitor-recent-checks';

const TODAY = '2026-12-09';
const YESTERDAY = '2026-12-08';
const TWO_DAYS_AGO = '2026-12-07';

const appOf = (id: string) => ({ id, name: id, iconUrl: null });

const competitor = (
  id: string,
  overrides: Partial<MovesCompetitor> = {},
): MovesCompetitor => ({
  app: appOf(id),
  delistedAt: null,
  versions: [],
  ratingCounts: new Map(),
  ...overrides,
});

const version = (
  before: string | null,
  after: string | null,
  capturedAt: string,
): VersionEventRow => ({ before, after, capturedAt: new Date(capturedAt) });

const check = (date: string, position: number | null): DepthCheck => ({
  date,
  position,
  depth: 200,
  resultCount: 50,
});

const keyword = (
  id: string,
  text: string,
  country: string,
  checks: Record<string, DepthCheck[]>,
): MovesKeyword => ({
  keyword: { id, text, country },
  checks: new Map(Object.entries(checks)),
});

const enteredToday = [check(TODAY, 7), check(YESTERDAY, 14)];
const enteredYesterday = [
  check(TODAY, 6),
  check(YESTERDAY, 8),
  check(TWO_DAYS_AGO, 15),
];

function spikingCounts(): Map<string, number> {
  const counts = new Map<string, number>();
  for (let back = 30; back >= 1; back -= 1) {
    counts.set(addUtcDays(TODAY, -back), 1000 + 5 * (30 - back));
  }
  counts.set(TODAY, 1145 + 100);
  return counts;
}

const movesOf = (
  competitors: readonly MovesCompetitor[],
  keywords: readonly MovesKeyword[] = [],
) =>
  competitorMoves({
    appId: 'you',
    since: YESTERDAY,
    today: TODAY,
    competitors,
    keywords,
  });

describe('competitorMoves', () => {
  it('reports only the delisting of a competitor delisted since yesterday', () => {
    const delta = competitor('delta', {
      delistedAt: new Date(`${YESTERDAY}T04:00:00Z`),
      versions: [version('1.0', '1.1', `${TODAY}T03:00:00Z`)],
      ratingCounts: spikingCounts(),
    });

    expect(
      movesOf(
        [delta],
        [keyword('k1', 'meme maker', 'us', { delta: enteredToday })],
      ),
    ).toEqual([
      { kind: 'delisted', date: YESTERDAY, competitor: appOf('delta') },
    ]);
  });

  it('reports nothing for a competitor delisted before yesterday', () => {
    const delta = competitor('delta', {
      delistedAt: new Date(`${TWO_DAYS_AGO}T23:59:00Z`),
      versions: [version('1.0', '1.1', `${TODAY}T03:00:00Z`)],
    });

    expect(movesOf([delta])).toEqual([]);
  });

  it('reports the newest version since yesterday', () => {
    const alpha = competitor('alpha', {
      versions: [
        version('1.0', '2.0', `${TODAY}T01:10:00Z`),
        version('2.0', '2.1', `${TODAY}T03:08:00Z`),
      ],
    });
    const echo = competitor('echo', {
      versions: [version('3.0', '3.1', `${TWO_DAYS_AGO}T23:00:00Z`)],
    });

    expect(movesOf([alpha, echo])).toEqual([
      {
        kind: 'version',
        date: TODAY,
        competitor: appOf('alpha'),
        from: '2.0',
        to: '2.1',
      },
    ]);
  });

  it('skips a version change to an unknown version', () => {
    const alpha = competitor('alpha', {
      versions: [
        version('2.0', null, `${TODAY}T03:00:00Z`),
        version(null, '2.0', `${YESTERDAY}T03:00:00Z`),
      ],
    });

    expect(movesOf([alpha])).toEqual([
      {
        kind: 'version',
        date: YESTERDAY,
        competitor: appOf('alpha'),
        from: null,
        to: '2.0',
      },
    ]);
  });

  it('reports a rating spike with its usual gain', () => {
    expect(
      movesOf([competitor('alpha', { ratingCounts: spikingCounts() })]),
    ).toEqual([
      {
        kind: 'ratingSpike',
        date: TODAY,
        competitor: appOf('alpha'),
        added: 100,
        usual: 5,
      },
    ]);
  });

  it('reports one rank move per competitor and keyword', () => {
    const moves = movesOf(
      [competitor('bravo')],
      [
        keyword('k1', 'meme maker', 'us', {
          you: [check(TODAY, 9), check(YESTERDAY, 7)],
          bravo: [check(TODAY, 8), check(YESTERDAY, 14)],
        }),
        keyword('k2', 'gif maker', 'us', {
          bravo: [
            check(TODAY, null),
            check(YESTERDAY, 12),
            check(TWO_DAYS_AGO, 4),
          ],
        }),
      ],
    );

    expect(moves).toEqual([
      {
        kind: 'overtook',
        date: TODAY,
        competitor: appOf('bravo'),
        keyword: { id: 'k1', text: 'meme maker', country: 'us' },
        you: check(TODAY, 9),
        them: check(TODAY, 8),
      },
      {
        kind: 'leftTopTen',
        date: TODAY,
        competitor: appOf('bravo'),
        keyword: { id: 'k2', text: 'gif maker', country: 'us' },
        from: check(TWO_DAYS_AGO, 4),
        to: check(TODAY, null),
      },
    ]);
  });

  it('orders by kind, then newest, then competitor, then keyword', () => {
    const moves = movesOf(
      [
        competitor('alpha'),
        competitor('bravo', {
          versions: [version('1.0', '1.1', `${TODAY}T02:00:00Z`)],
        }),
      ],
      [
        keyword('k1', 'gif maker', 'de', {
          you: [check(TODAY, 12), check(YESTERDAY, 9)],
          alpha: [check(TODAY, 8), check(YESTERDAY, 10)],
        }),
        keyword('k2', 'meme maker', 'us', {
          alpha: enteredYesterday,
          bravo: enteredToday,
        }),
        keyword('k3', 'art maker', 'us', { alpha: enteredYesterday }),
        keyword('k4', 'meme maker', 'de', {
          alpha: enteredYesterday,
          bravo: enteredYesterday,
        }),
      ],
    );

    expect(
      moves.map((move) => [
        move.kind,
        move.competitor.id,
        move.date,
        'keyword' in move ? `${move.keyword.text} ${move.keyword.country}` : '',
      ]),
    ).toEqual([
      ['version', 'bravo', TODAY, ''],
      ['overtook', 'alpha', TODAY, 'gif maker de'],
      ['enteredTopTen', 'bravo', TODAY, 'meme maker us'],
      ['enteredTopTen', 'alpha', YESTERDAY, 'art maker us'],
      ['enteredTopTen', 'alpha', YESTERDAY, 'meme maker de'],
      ['enteredTopTen', 'alpha', YESTERDAY, 'meme maker us'],
      ['enteredTopTen', 'bravo', YESTERDAY, 'meme maker de'],
    ]);
  });

  it('gives a competitor added yesterday only its version', () => {
    const foxtrot = competitor('foxtrot', {
      versions: [version(null, '4.0', `${TODAY}T03:00:00Z`)],
      ratingCounts: new Map([
        [YESTERDAY, 100],
        [TODAY, 400],
      ]),
    });

    expect(
      movesOf(
        [foxtrot],
        [keyword('k1', 'meme maker', 'us', { foxtrot: [check(TODAY, 5)] })],
      ).map((move) => move.kind),
    ).toEqual(['version']);
  });
});
