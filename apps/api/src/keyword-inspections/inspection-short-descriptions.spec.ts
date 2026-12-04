import { Store } from '@prisma/client';
import { KeywordInspection, KeywordInspectionResult } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { withShortDescriptions } from './inspection-short-descriptions';

const resultAt = (position: number): KeywordInspectionResult => ({
  position,
  storeAppId: `app.${position}`,
  title: `App ${position}`,
  developer: null,
  iconUrl: null,
  ratingAvg: null,
  ratingCount: null,
  releasedAt: null,
  updatedAt: null,
  titleMatch: 'none',
  titleSegments: [],
});

const inspectionOf = (
  overrides: Partial<KeywordInspection> = {},
): KeywordInspection => ({
  id: 'inspection',
  keywordId: 'keyword',
  keyword: 'habit tracker',
  store: Store.GOOGLE_PLAY,
  country: 'de',
  status: 'DONE',
  requestedAt: '2026-12-03T23:59:00.000Z',
  startedAt: '2026-12-03T23:59:10.000Z',
  completedAt: '2026-12-04T00:00:05.000Z',
  volume: 40,
  difficulty100: 30,
  opportunity: 50,
  resultCount: 12,
  provenance: null,
  suggestReach: null,
  signals: null,
  competition: null,
  results: Array.from({ length: 12 }, (_, index) => resultAt(index + 1)),
  suggestions: [],
  previous: null,
  failure: null,
  ...overrides,
});

function prismaWith(rows: { storeAppId: string; text: string; day: Date }[]) {
  const findMany = jest.fn().mockResolvedValue(rows);
  return {
    findMany,
    prisma: { playShortDescription: { findMany } } as unknown as PrismaService,
  };
}

describe('withShortDescriptions', () => {
  it('adds the kept text, its marked words and the day it was read', async () => {
    const { prisma } = prismaWith([
      {
        storeAppId: 'app.2',
        text: 'Track every habit',
        day: new Date('2026-12-03T00:00:00.000Z'),
      },
    ]);

    const { results } = await withShortDescriptions(prisma, inspectionOf());

    expect(results[0]).toEqual(resultAt(1));
    expect(results[1]).toEqual({
      ...resultAt(2),
      shortDescription: 'Track every habit',
      shortDescriptionSegments: [
        { text: 'Track every ', match: 'none' },
        { text: 'habit', match: 'exact' },
      ],
      shortDescriptionSeenOn: '2026-12-03',
    });
  });

  it('reads the top 10 in the inspected country up to the day it completed', async () => {
    const { prisma, findMany } = prismaWith([]);

    await withShortDescriptions(prisma, inspectionOf());

    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          storeAppId: {
            in: Array.from({ length: 10 }, (_, index) => `app.${index + 1}`),
          },
          country: 'de',
          day: {
            gte: new Date('2026-11-19T00:00:00.000Z'),
            lte: new Date('2026-12-04T00:00:00.000Z'),
          },
        },
      }),
    );
  });

  it.each([
    ['an App Store inspection', { store: Store.APP_STORE }],
    ['an inspection without results', { results: [] }],
  ])('reads nothing for %s', async (_, overrides) => {
    const { prisma, findMany } = prismaWith([]);
    const inspection = inspectionOf(overrides);

    expect(await withShortDescriptions(prisma, inspection)).toEqual(inspection);
    expect(findMany).not.toHaveBeenCalled();
  });
});
