import {
  bestCompetitor,
  existingGapLists,
  gapFacts,
  gapKeyword,
  GapRow,
} from './competitor-gaps';
import { gapEntry, OTHER, RIVAL } from './competitor-gaps.fixture';

const competitors = [
  { id: RIVAL, name: 'Rival' },
  { id: OTHER, name: 'Other' },
];

const listsOf = (entries: GapRow[]) => existingGapLists(entries, competitors);

const textsOf = (rows: { text: string }[]) => rows.map(({ text }) => text);

describe('existingGapLists', () => {
  it('lists a keyword only a competitor ranks for, best opportunity first and null as zero', () => {
    const gaps = listsOf([
      gapEntry({ text: 'low', positions: { [RIVAL]: 5 }, opportunity: 10 }),
      gapEntry({ text: 'none', positions: { [RIVAL]: 7 }, opportunity: null }),
      gapEntry({ text: 'high', positions: { [RIVAL]: 9 }, opportunity: 70 }),
    ]);

    expect(textsOf(gaps.theyRankYouDont)).toEqual(['high', 'low', 'none']);
    expect(gaps.theyRankYouDont[0]).toMatchObject({
      yourPosition: null,
      bestCompetitorPosition: 9,
      bestCompetitorId: RIVAL,
      gap: null,
    });
  });

  it('lists a keyword only the app ranks for', () => {
    const gaps = listsOf([gapEntry({ you: 3, positions: { [RIVAL]: null } })]);

    expect(gaps.youRankTheyDont).toHaveLength(1);
    expect(gaps.youRankTheyDont[0]).toMatchObject({
      yourPosition: 3,
      bestCompetitorPosition: null,
      bestCompetitorId: null,
      gap: null,
    });
  });

  it('lists a keyword a competitor outranks the app on with the distance', () => {
    const gaps = listsOf([gapEntry({ you: 20, positions: { [RIVAL]: 5 } })]);

    expect(gaps.outranked).toEqual([
      expect.objectContaining({ yourPosition: 20, gap: 15 }),
    ]);
  });

  it.each([
    ['the app is ahead', 2, 8],
    ['the positions tie', 5, 5],
    ['nobody ranks', null, null],
  ])('leaves a keyword out of every list when %s', (_, you, rival) => {
    const gaps = listsOf([gapEntry({ you, positions: { [RIVAL]: rival } })]);

    expect(gaps).toEqual({
      theyRankYouDont: [],
      youRankTheyDont: [],
      outranked: [],
    });
  });
});

describe('bestCompetitor', () => {
  it('picks the competitor with the best position', () => {
    const { row } = gapEntry({ positions: { [RIVAL]: 9, [OTHER]: 4 } });

    expect(bestCompetitor(row, competitors)).toEqual({
      id: OTHER,
      position: 4,
    });
  });

  it('keeps the first listed competitor on a tie', () => {
    const { row } = gapEntry({ positions: { [RIVAL]: 6, [OTHER]: 6 } });

    expect(bestCompetitor(row, competitors)?.id).toBe(RIVAL);
  });

  it('answers nothing when no competitor ranks', () => {
    const { row } = gapEntry({ positions: { [RIVAL]: null } });

    expect(bestCompetitor(row, competitors)).toBeUndefined();
  });
});

describe('gapKeyword', () => {
  it('converts the raw difficulty to the 0 to 100 scale', () => {
    const { row, item } = gapEntry({ difficulty: 6 });

    expect(gapKeyword(row, item, undefined, null).difficulty).toBe(60);
  });

  it('keeps a missing difficulty null', () => {
    const { row, item } = gapEntry({ difficulty: null });

    expect(gapKeyword(row, item, undefined, null).difficulty).toBeNull();
  });
});

describe('gapFacts', () => {
  const factsOf = (scores: {
    traffic: number | null;
    difficulty: number | null;
  }) => gapFacts({ ...gapEntry().row, ...scores }, new Map());

  it('scores a keyword from its traffic and difficulty', () => {
    expect(factsOf({ traffic: 5, difficulty: 4 })).toMatchObject({
      volume: 50,
      opportunity: 60,
    });
  });

  it.each([
    [{ traffic: null, difficulty: 4 }, null],
    [{ traffic: 5, difficulty: null }, 50],
    [{ traffic: null, difficulty: null }, null],
  ])('answers no opportunity for %o', (scores, volume) => {
    expect(factsOf(scores)).toMatchObject({ volume, opportunity: null });
  });

  it('dates a keyword by the newest check of the own app', () => {
    const { row } = gapEntry();
    const check = { day: '2026-11-03', position: null };

    expect(
      gapFacts(row, new Map([[row.keywordId, check]])).latestCheckedOn,
    ).toBe('2026-11-03');
    expect(gapFacts(row, new Map()).latestCheckedOn).toBeNull();
  });
});
