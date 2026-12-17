import {
  enteredTopTenSince,
  leftTopTenSince,
  overtakeSince,
  RANK_MOVE_EARLIER_CHECKS,
  rankMoveSince,
} from './competitor-rank-moves';
import { DepthCheck } from './competitor-recent-checks';

const SINCE = '2026-12-08';

type Entry = [
  date: string,
  position: number | null,
  extra?: Partial<Pick<DepthCheck, 'depth' | 'resultCount'>>,
];

const checks = (...entries: Entry[]): DepthCheck[] =>
  entries.map(([date, position, extra]) => ({
    date,
    position,
    depth: 200,
    resultCount: 50,
    ...extra,
  }));

describe('enteredTopTenSince', () => {
  it('finds a competitor entering the top 10 today', () => {
    expect(
      enteredTopTenSince(checks(['2026-12-09', 7], ['2026-12-08', 14]), SINCE),
    ).toEqual({
      kind: 'enteredTopTen',
      date: '2026-12-09',
      from: { date: '2026-12-08', position: 14, depth: 200, resultCount: 50 },
      to: { date: '2026-12-09', position: 7, depth: 200, resultCount: 50 },
    });
  });

  it('counts 10 as inside and 11 as outside', () => {
    expect(
      enteredTopTenSince(checks(['2026-12-09', 10], ['2026-12-08', 11]), SINCE),
    ).toMatchObject({ kind: 'enteredTopTen', date: '2026-12-09' });
  });

  it('enters from not found', () => {
    expect(
      enteredTopTenSince(
        checks(['2026-12-09', 9], ['2026-12-08', null]),
        SINCE,
      ),
    ).toMatchObject({
      kind: 'enteredTopTen',
      from: { position: null, depth: 200 },
    });
  });

  it("keeps yesterday's entry while it holds", () => {
    expect(
      enteredTopTenSince(
        checks(['2026-12-09', 6], ['2026-12-08', 8], ['2026-12-07', 15]),
        SINCE,
      ),
    ).toMatchObject({
      kind: 'enteredTopTen',
      date: '2026-12-08',
      from: { position: 15 },
      to: { position: 8 },
    });
  });

  it('enters after two checks outside', () => {
    expect(
      enteredTopTenSince(
        checks(['2026-12-09', 7], ['2026-12-08', 14], ['2026-12-07', 16]),
        SINCE,
      ),
    ).toMatchObject({ from: { position: 14 }, to: { position: 7 } });
  });

  it('skips the return from a one check dip', () => {
    expect(
      enteredTopTenSince(
        checks(['2026-12-09', 8], ['2026-12-08', 12], ['2026-12-07', 6]),
        SINCE,
      ),
    ).toBeNull();
  });

  it('ignores an entry before yesterday', () => {
    expect(
      enteredTopTenSince(
        checks(
          ['2026-12-09', 6],
          ['2026-12-08', 7],
          ['2026-12-07', 8],
          ['2026-12-06', 15],
        ),
        SINCE,
      ),
    ).toBeNull();
  });

  it('needs a check before the first one inside', () => {
    expect(enteredTopTenSince(checks(['2026-12-09', 4]), SINCE)).toBeNull();
  });
});

describe('leftTopTenSince', () => {
  it('confirms an exit on the second check outside', () => {
    expect(
      leftTopTenSince(
        checks(['2026-12-09', 15], ['2026-12-08', 14], ['2026-12-07', 7]),
        SINCE,
      ),
    ).toEqual({
      kind: 'leftTopTen',
      date: '2026-12-09',
      from: { date: '2026-12-07', position: 7, depth: 200, resultCount: 50 },
      to: { date: '2026-12-09', position: 15, depth: 200, resultCount: 50 },
    });
  });

  it('waits for the second check outside', () => {
    expect(
      leftTopTenSince(checks(['2026-12-09', 14], ['2026-12-08', 7]), SINCE),
    ).toBeNull();
    expect(
      leftTopTenSince(
        checks(['2026-12-09', 14], ['2026-12-08', 7], ['2026-12-07', 6]),
        SINCE,
      ),
    ).toBeNull();
  });

  it('leaves to not found', () => {
    expect(
      leftTopTenSince(
        checks(['2026-12-09', null], ['2026-12-08', null], ['2026-12-07', 4]),
        SINCE,
      ),
    ).toMatchObject({ kind: 'leftTopTen', to: { position: null } });
  });

  it('leaves to a search that listed no apps', () => {
    expect(
      leftTopTenSince(
        checks(
          ['2026-12-09', null, { resultCount: 0 }],
          ['2026-12-08', null, { resultCount: 0 }],
          ['2026-12-07', 4],
        ),
        SINCE,
      ),
    ).toMatchObject({ to: { position: null, resultCount: 0 } });
  });

  it('skips a one check dip', () => {
    expect(
      leftTopTenSince(
        checks(['2026-12-09', 8], ['2026-12-08', 12], ['2026-12-07', 6]),
        SINCE,
      ),
    ).toBeNull();
  });

  it('ignores an exit confirmed before yesterday', () => {
    expect(
      leftTopTenSince(
        checks(
          ['2026-12-09', 18],
          ['2026-12-08', 17],
          ['2026-12-07', 15],
          ['2026-12-06', 14],
          ['2026-12-05', 7],
        ),
        SINCE,
      ),
    ).toBeNull();
  });
});

describe('overtakeSince', () => {
  it('finds a pass today', () => {
    expect(
      overtakeSince(
        checks(['2026-12-09', 12], ['2026-12-08', 9]),
        checks(['2026-12-09', 8], ['2026-12-08', 10]),
        SINCE,
      ),
    ).toEqual({
      kind: 'overtook',
      date: '2026-12-09',
      you: { date: '2026-12-09', position: 12, depth: 200, resultCount: 50 },
      rival: { date: '2026-12-09', position: 8, depth: 200, resultCount: 50 },
    });
  });

  it('counts the app falling out of the results', () => {
    expect(
      overtakeSince(
        checks(['2026-12-09', null], ['2026-12-08', 5]),
        checks(['2026-12-09', 6], ['2026-12-08', 7]),
        SINCE,
      ),
    ).toMatchObject({ kind: 'overtook', you: { position: null } });
  });

  it('needs the app within the top 30 before the pass', () => {
    const rival = checks(['2026-12-09', 29], ['2026-12-08', 32]);

    expect(
      overtakeSince(
        checks(['2026-12-09', 33], ['2026-12-08', 31]),
        rival,
        SINCE,
      ),
    ).toBeNull();
    expect(
      overtakeSince(
        checks(['2026-12-09', 33], ['2026-12-08', 30]),
        rival,
        SINCE,
      ),
    ).toMatchObject({ kind: 'overtook', date: '2026-12-09' });
  });

  it('needs the rival checked on both days', () => {
    expect(
      overtakeSince(
        checks(['2026-12-09', 12], ['2026-12-08', 9]),
        checks(['2026-12-09', 8]),
        SINCE,
      ),
    ).toBeNull();
  });

  it('ignores a pass before yesterday', () => {
    expect(
      overtakeSince(
        checks(
          ['2026-12-09', 12],
          ['2026-12-08', 12],
          ['2026-12-07', 12],
          ['2026-12-06', 9],
        ),
        checks(
          ['2026-12-09', 8],
          ['2026-12-08', 8],
          ['2026-12-07', 8],
          ['2026-12-06', 10],
        ),
        SINCE,
      ),
    ).toBeNull();
  });
});

describe('rankMoveSince', () => {
  it('prefers an overtake to an entry on one day', () => {
    expect(
      rankMoveSince(
        checks(['2026-12-09', 9], ['2026-12-08', 7]),
        checks(['2026-12-09', 8], ['2026-12-08', 14]),
        SINCE,
      ),
    ).toMatchObject({ kind: 'overtook', date: '2026-12-09' });
  });

  it('answers the newest move', () => {
    expect(
      rankMoveSince(
        [],
        checks(
          ['2026-12-09', 15],
          ['2026-12-08', 14],
          ['2026-12-07', 7],
          ['2026-12-06', 16],
        ),
        '2026-12-07',
      ),
    ).toMatchObject({ kind: 'leftTopTen', date: '2026-12-09' });
  });

  it('keeps an entry newer than an overtake', () => {
    expect(
      rankMoveSince(
        checks(['2026-12-09', 3], ['2026-12-08', 13], ['2026-12-07', 9]),
        checks(['2026-12-09', 8], ['2026-12-08', 12], ['2026-12-07', 14]),
        SINCE,
      ),
    ).toMatchObject({ kind: 'enteredTopTen', date: '2026-12-09' });
  });

  it('answers nothing without a move', () => {
    expect(
      rankMoveSince(
        checks(['2026-12-09', 3], ['2026-12-08', 3]),
        checks(['2026-12-09', 5], ['2026-12-08', 5]),
        SINCE,
      ),
    ).toBeNull();
  });

  it.each([
    [
      [5, 5, 5, 5, 5],
      [6, 7, 14, 5, 3],
    ],
    [
      [5, 5, 5, 5, 5],
      [14, 15, 5, 6, 6],
    ],
    [
      [12, 11, 9, 9, 9],
      [8, 8, 12, 12, 12],
    ],
    [
      [20, 11, 9, 4, 3],
      [8, 14, 13, 6, 5],
    ],
  ])('judges %j against %j on the newest checks alone', (you, rival) => {
    const days = [
      '2026-12-09',
      '2026-12-08',
      '2026-12-07',
      '2026-12-06',
      '2026-12-05',
    ];
    const series = (positions: number[]): DepthCheck[] =>
      checks(
        ...positions.map((position, index): Entry => [days[index], position]),
      );
    const moving = days.filter((day) => day >= SINCE).length;
    const newest = (positions: number[]): DepthCheck[] =>
      series(positions).slice(0, moving + RANK_MOVE_EARLIER_CHECKS);

    expect(rankMoveSince(newest(you), newest(rival), SINCE)).toEqual(
      rankMoveSince(series(you), series(rival), SINCE),
    );
  });
});
