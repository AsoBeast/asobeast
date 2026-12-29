import { confirmedDays, confirmedRankings } from './confirmed-checks';

type Position = number | null | undefined;

const dateAt = (index: number): string =>
  `2026-07-${String(index + 1).padStart(2, '0')}`;

const checksOf = (...positions: Position[]) =>
  positions.flatMap((position, index) =>
    position === undefined ? [] : [{ date: dateAt(index), position }],
  );

const confirmed = (...positions: Position[]) =>
  confirmedDays(checksOf(...positions)).map(({ position }) => position);

describe('confirmedDays', () => {
  it.each([
    { shows: 'one day out of the results', row: [3, 9, 9, null, 9, 9], at: 3 },
    { shows: 'one lower day', row: [3, 9, 9, 40, 9, 9], at: 3 },
  ])('reads $shows at the level around it', ({ row, at }) => {
    expect(confirmed(...row)[at]).toBe(9);
  });

  it('keeps a fall that two checks show', () => {
    expect(confirmed(3, 9, 9, null, null)).toEqual([3, 9, 9, null, null]);
    expect(confirmed(3, 3, 9, 12)).toEqual([3, 3, 9, 9]);
  });

  it('waits for a second check of the newest fall', () => {
    expect(confirmed(3, 3, 3, 9)).toEqual([3, 3, 3, 3]);
  });

  it('counts an improvement at once', () => {
    expect(confirmed(9, 9, 9, 3)).toEqual([9, 9, 9, 3]);
  });

  it('keeps a keyword that swings between two positions', () => {
    expect(confirmed(9, 3, 9, 3, 9)).toEqual([9, 3, 9, 3, 9]);
  });

  it('looks for the second check past a missed day', () => {
    expect(confirmed(9, undefined, undefined, 9)).toEqual([9, 9]);
    expect(confirmed(3, 9, undefined, null, undefined, 9)).toEqual([
      3, 9, 9, 9,
    ]);
  });

  it('keeps the only check of a keyword', () => {
    expect(confirmed(null)).toEqual([null]);
    expect(confirmed()).toEqual([]);
  });

  it('reads checks in any order and leaves the given ones alone', () => {
    const checks = checksOf(3, 3, null, 3).reverse();

    expect(confirmedDays(checks).map(({ position }) => position)).toEqual([
      3, 3, 3, 3,
    ]);
    expect(checks.map(({ position }) => position)).toEqual([3, null, 3, 3]);
  });
});

describe('confirmedRankings', () => {
  it('reads the asked keywords and an unchecked one as empty', () => {
    const rankings = confirmedRankings(
      new Map([
        ['kw_1', checksOf(3, 3, null)],
        ['kw_2', checksOf(5)],
      ]),
      [{ keywordId: 'kw_1' }, { keywordId: 'kw_3' }],
    );

    expect([...rankings.keys()]).toEqual(['kw_1', 'kw_3']);
    expect(rankings.get('kw_1')?.at(-1)?.position).toBe(3);
    expect(rankings.get('kw_3')).toEqual([]);
  });
});
