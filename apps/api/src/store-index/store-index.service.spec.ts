import { addDays } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import * as overlap from './rank-biased-overlap';
import {
  SearchSourceEpochRow,
  SearchSourceEpochs,
} from './search-source-epochs';
import { KEYWORD_CHUNK, StoreIndexService } from './store-index.service';
import { STORE_INDEX_METHOD } from './store-index-method';

const NOW = new Date('2026-12-10T00:30:00.000Z');

const EPOCHS: SearchSourceEpochRow[] = [
  {
    store: 'GOOGLE_PLAY',
    source: 'google_play:1:direct',
    firstSeenAt: new Date('2026-10-01T00:00:00.000Z'),
  },
];

const closedDayKeys = [
  '2026-12-03',
  '2026-12-04',
  '2026-12-05',
  '2026-12-06',
  '2026-12-07',
  '2026-12-08',
  '2026-12-09',
];

const build = ({
  history = EPOCHS,
  stored = [] as string[],
  keywordIds = ['k1'],
} = {}) => {
  const calls: string[] = [];
  const epochs = {
    record: jest.fn(() => {
      calls.push('record');
      return Promise.resolve();
    }),
    history: jest.fn(() => {
      calls.push('history');
      return Promise.resolve(history);
    }),
  };
  const prisma = {
    storeIndexDay: {
      findMany: jest.fn().mockResolvedValue(
        stored.map((key) => ({
          store: 'GOOGLE_PLAY',
          country: 'us',
          day: new Date(`${key}T00:00:00.000Z`),
        })),
      ),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    keyword: {
      findMany: jest
        .fn()
        .mockResolvedValue(
          keywordIds.map((id) => ({ id, store: 'GOOGLE_PLAY', country: 'us' })),
        ),
    },
    serpEntry: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const service = new StoreIndexService(
    prisma as unknown as PrismaService,
    epochs as unknown as SearchSourceEpochs,
  );
  return { service, prisma, epochs, calls };
};

describe('StoreIndexService', () => {
  it('records the source before it scores', async () => {
    const { service, calls } = build();
    await service.recordClosedDays(NOW);
    expect(calls).toEqual(['record', 'history']);
  });

  it('reads nothing more without a closed day', async () => {
    const { service, prisma } = build({ history: [] });
    await expect(service.recordClosedDays(NOW)).resolves.toEqual({
      days: 0,
      rows: 0,
      scored: 0,
    });
    expect(prisma.storeIndexDay.findMany).not.toHaveBeenCalled();
    expect(prisma.keyword.findMany).not.toHaveBeenCalled();
  });

  it('asks only for rows of the current method on the closed days', async () => {
    const { service, prisma } = build();
    await service.recordClosedDays(NOW);
    expect(prisma.storeIndexDay.findMany).toHaveBeenCalledWith({
      where: {
        method: STORE_INDEX_METHOD,
        day: {
          in: closedDayKeys.map((key) => new Date(`${key}T00:00:00.000Z`)),
        },
      },
      select: { store: true, country: true, day: true },
    });
  });

  it('skips a market whose days are all stored', async () => {
    const { service, prisma } = build({ stored: closedDayKeys });
    await expect(service.recordClosedDays(NOW)).resolves.toEqual({
      days: 7,
      rows: 0,
      scored: 0,
    });
    expect(prisma.serpEntry.findMany).not.toHaveBeenCalled();
    expect(prisma.storeIndexDay.createMany).not.toHaveBeenCalled();
  });

  it('loads keywords in chunks', async () => {
    const keywordIds = Array.from({ length: 250 }, (_, index) => `k${index}`);
    const { service, prisma } = build({ keywordIds });
    await service.recordClosedDays(NOW);
    const sizes = prisma.serpEntry.findMany.mock.calls.map(
      ([args]: [{ where: { keywordId: { in: string[] } } }]) =>
        args.where.keywordId.in.length,
    );
    expect(KEYWORD_CHUNK).toBe(100);
    expect(sizes).toEqual([100, 100, 50]);
  });

  it('measures each day of a keyword once across the pending days', async () => {
    const { service, prisma } = build();
    const last = new Date('2026-12-09T00:00:00.000Z');
    prisma.serpEntry.findMany.mockResolvedValue(
      Array.from({ length: 36 }, (_, offset) => addDays(last, -offset)).flatMap(
        (date) =>
          'abcdefghij'.split('').map((storeAppId) => ({
            keywordId: 'k1',
            date,
            storeAppId,
            createdAt: date,
          })),
      ),
    );
    const distance = jest.spyOn(overlap, 'rankBiasedDistance');
    await service.recordClosedDays(NOW);
    expect(distance.mock.calls.length).toBeLessThanOrEqual(35 + 7);
    distance.mockRestore();
  });

  it('writes nothing for a market without a pair on any day', async () => {
    const { service, prisma } = build();
    await expect(service.recordClosedDays(NOW)).resolves.toEqual({
      days: 7,
      rows: 0,
      scored: 0,
    });
    expect(prisma.storeIndexDay.createMany).not.toHaveBeenCalled();
  });
});
