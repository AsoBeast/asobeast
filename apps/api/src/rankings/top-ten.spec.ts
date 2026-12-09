import { SERP_DEPTH } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { TOP_TEN_ROWS, loadTopTens, topTenOf } from './top-ten';

describe('top ten', () => {
  it('filters rows to the positions of the top 10', () => {
    expect(TOP_TEN_ROWS).toEqual({ position: { lte: 10 } });
    expect(TOP_TEN_ROWS.position.lte).toBe(SERP_DEPTH);
  });

  it('keeps the entries at positions 1 to 10 in order', () => {
    const entries = [1, 2, 10, 11, 50].map((position) => ({
      position,
      storeAppId: `app-${position}`,
    }));

    expect(topTenOf(entries)).toEqual([
      { position: 1, storeAppId: 'app-1' },
      { position: 2, storeAppId: 'app-2' },
      { position: 10, storeAppId: 'app-10' },
    ]);
  });

  it('keeps an empty list empty', () => {
    expect(topTenOf([])).toEqual([]);
  });
});

describe('loadTopTens', () => {
  it('reads one top 10 per keyword and day and keys it by day', async () => {
    const capturedAt = new Date('2026-12-09T07:01:00.000Z');
    const queryRaw = jest
      .fn()
      .mockResolvedValue([
        { keywordId: 'k1', day: '2026-12-09', apps: ['a', 'b'], capturedAt },
      ]);
    const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
    const from = new Date('2026-11-10T00:00:00.000Z');
    const to = new Date('2026-12-09T00:00:00.000Z');
    const lists = await loadTopTens(prisma, ['k1', 'k2'], from, to);
    const [strings, ...values] = queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = strings.join('?');
    expect(sql).toContain('array_agg("storeAppId" ORDER BY position)');
    expect(sql).toContain('max("createdAt")');
    expect(sql).toContain('GROUP BY "keywordId", date');
    expect(values).toEqual([['k1', 'k2'], '2026-11-10', '2026-12-09', 10]);
    expect(lists.get('k1')?.get('2026-12-09')).toEqual({
      apps: ['a', 'b'],
      capturedAt,
    });
    expect(lists.has('k2')).toBe(false);
  });
});
