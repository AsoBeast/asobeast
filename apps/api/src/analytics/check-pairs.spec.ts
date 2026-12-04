import type { Ranking, TrackedRow } from './analytics.support';
import { checkPairs } from './check-pairs';
import { rankingAt } from './days';

const FROM = new Date('2026-07-06T00:00:00.000Z');
const TO = new Date('2026-07-13T00:00:00.000Z');

const row = (keywordId: string, rankings: Ranking[]): TrackedRow => ({
  keywordId,
  source: 'TITLE',
  relevance: null,
  keyword: { text: keywordId, country: 'us', metrics: [], rankings },
});

const pickFrom = (rankings: Ranking[]) => rankingAt(rankings, FROM);
const pickTo = (rankings: Ranking[]) => rankingAt(rankings, TO);

describe('checkPairs', () => {
  it('keeps every row in order with its two picks', () => {
    const first = row('kw_1', [
      { position: 9, depth: 200, date: FROM, resultCount: 80 },
      { position: 3, depth: 100, date: TO },
    ]);
    const second = row('kw_2', [
      { position: 12, depth: 200, date: FROM, resultCount: null },
      { position: null, depth: 50, date: TO, resultCount: 50 },
    ]);

    expect(checkPairs([first, second], pickFrom, pickTo)).toEqual([
      {
        row: first,
        from: { position: 9, depth: 200, resultCount: 80, date: FROM },
        to: { position: 3, depth: 100, resultCount: null, date: TO },
      },
      {
        row: second,
        from: { position: 12, depth: 200, resultCount: null, date: FROM },
        to: { position: null, depth: 50, resultCount: 50, date: TO },
      },
    ]);
  });

  it('reads a non positive position as not ranked', () => {
    const [pair] = checkPairs(
      [
        row('kw_1', [
          { position: 0, depth: 200, date: FROM },
          { position: -1, depth: 200, date: TO },
        ]),
      ],
      pickFrom,
      pickTo,
    );

    expect(pair.from?.position).toBeNull();
    expect(pair.to?.position).toBeNull();
  });

  it('answers null for a side without a check', () => {
    const [pair] = checkPairs(
      [row('kw_1', [{ position: 4, depth: 200, date: TO }])],
      pickFrom,
      pickTo,
    );

    expect(pair.from).toBeNull();
    expect(pair.to?.position).toBe(4);
  });
});
