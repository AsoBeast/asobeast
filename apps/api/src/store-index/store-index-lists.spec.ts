import { addDays, toDateKey } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { rankBiasedDistance } from './rank-biased-overlap';
import { BaselineDays } from './store-index-calendar';
import {
  DayList,
  DayPairs,
  KeywordDays,
  loadTopTens,
  pairsByDay,
} from './store-index-lists';

const DAY = new Date('2026-12-10T00:00:00.000Z');
const TOP = 'abcdefghij'.split('');
const SWAPPED = [...TOP.slice(0, 8), 'j', 'i'];

const on = (offset: number): Date => addDays(DAY, offset);

const list = (
  offset: number,
  apps: string[] = TOP,
  hour = 3,
): [string, DayList] => [
  toDateKey(on(offset)),
  { apps, capturedAt: new Date(on(offset).getTime() + hour * 3_600_000) },
];

const keywordOn = (offsets: readonly number[]): KeywordDays =>
  new Map(
    offsets.map((offset) => list(offset, offset % 2 === 0 ? TOP : SWAPPED)),
  );

const dayPairs = (
  keywords: ReadonlyMap<string, KeywordDays>,
  day: Date,
  baseline: BaselineDays,
): DayPairs => pairsByDay(keywords, [{ day, baseline }])[0];

const noBaseline: BaselineDays = { inEpoch: [], inherited: [] };

const offsets = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

describe('dayPairs', () => {
  it('counts only keywords checked on both earlier days as expected', () => {
    const keywords = new Map<string, KeywordDays>([
      ['A', keywordOn([-2, -1, 0])],
      ['B', keywordOn([-1, 0])],
      ['C', keywordOn([-2, -1])],
      ['D', keywordOn([-2, 0])],
    ]);
    const result = dayPairs(keywords, DAY, noBaseline);
    expect(result.expected).toBe(2);
    expect(result.checked).toBe(1);
    expect(result.pairs).toHaveLength(2);
  });

  it('measures the gap between the two captures', () => {
    const keywords = new Map<string, KeywordDays>([
      ['A', new Map([list(-1, TOP, 8), list(0, TOP, 7)])],
    ]);
    expect(dayPairs(keywords, DAY, noBaseline).pairs[0].gapHours).toBe(23);
  });

  it('keeps an in epoch baseline once it has fourteen days', () => {
    const keywords = new Map([['A', keywordOn(offsets(-30, 0))]]);
    const [pair] = dayPairs(keywords, DAY, {
      inEpoch: offsets(-14, -1).map(on),
      inherited: offsets(-24, -15).map(on),
    }).pairs;
    expect(pair.baseline).toHaveLength(14);
    expect(pair.inherited).toBe(false);
  });

  it('reaches into inherited days below fourteen', () => {
    const keywords = new Map([['A', keywordOn(offsets(-30, 0))]]);
    const [pair] = dayPairs(keywords, DAY, {
      inEpoch: offsets(-13, -1).map(on),
      inherited: offsets(-23, -14).map(on),
    }).pairs;
    expect(pair.baseline).toHaveLength(23);
    expect(pair.inherited).toBe(true);
    expect(pair.baseline[0]).toBe(rankBiasedDistance(TOP, SWAPPED));
  });

  it('leaves a short day out of the baseline', () => {
    const days = keywordOn(offsets(-30, 0));
    days.set(...list(-5, ['a', 'b', 'c']));
    const [pair] = dayPairs(new Map([['A', days]]), DAY, {
      inEpoch: offsets(-14, -1).map(on),
      inherited: [],
    }).pairs;
    expect(pair.baseline).toHaveLength(12);
  });
});

describe('loadTopTens', () => {
  it('reads the top 10 of the keywords in order and keys them by day', async () => {
    const day = new Date('2026-12-09T00:00:00.000Z');
    const findMany = jest.fn().mockResolvedValue([
      {
        keywordId: 'k1',
        date: day,
        storeAppId: 'a',
        createdAt: new Date('2026-12-09T07:00:00.000Z'),
      },
      {
        keywordId: 'k1',
        date: day,
        storeAppId: 'b',
        createdAt: new Date('2026-12-09T07:01:00.000Z'),
      },
    ]);
    const prisma = { serpEntry: { findMany } } as unknown as PrismaService;
    const from = new Date('2026-11-10T00:00:00.000Z');
    const lists = await loadTopTens(prisma, ['k1', 'k2'], from, day);
    expect(findMany).toHaveBeenCalledWith({
      where: {
        keywordId: { in: ['k1', 'k2'] },
        date: { gte: from, lte: day },
        position: { lte: 10 },
      },
      orderBy: [{ keywordId: 'asc' }, { date: 'asc' }, { position: 'asc' }],
      select: {
        keywordId: true,
        date: true,
        storeAppId: true,
        createdAt: true,
      },
    });
    expect(lists.get('k1')?.get('2026-12-09')).toEqual({
      apps: ['a', 'b'],
      capturedAt: new Date('2026-12-09T07:01:00.000Z'),
    });
    expect(lists.has('k2')).toBe(false);
  });
});
