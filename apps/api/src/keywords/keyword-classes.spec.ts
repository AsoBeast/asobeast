import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { trackedKeywordClasses } from './keyword-classes';
import { listingFacts } from './listing-facts';

jest.mock('./listing-facts');

const signals = {
  suggestReach: 'hit',
  suggestPrefixLength: 2,
  suggestPosition: 8,
  serpRelevance: 0.3,
  medianRatingCount: 45_000,
  flags: [],
  officialPopularity: null,
  estimatedTraffic: 6.2,
  entryDifficulty: null,
};

const leader = { title: 'App Santander', developer: 'D', storeAppId: '1' };

const APP = {
  id: 'app1',
  country: 'mx',
  defaultLocalization: null,
  store: Store.APP_STORE,
};

const prismaWith = (keywordClass: string | null) =>
  ({
    trackedKeyword: {
      findMany: jest.fn().mockResolvedValue([
        {
          keywordId: 'k1',
          keywordClass,
          active: true,
          keyword: {
            text: 'santander',
            country: 'mx',
          },
        },
      ]),
    },
    $queryRaw: jest
      .fn()
      .mockResolvedValue([
        { keywordId: 'k1', stats: { signals, top10: [leader] } },
      ]),
  }) as unknown as PrismaService;

describe('trackedKeywordClasses', () => {
  const classOf = jest.fn().mockReturnValue('competitorBrand');

  beforeEach(() => {
    classOf.mockClear();
    jest.mocked(listingFacts).mockResolvedValue({ snapshotText: '', classOf });
  });

  it('hands the stored search leaders to the classifier', async () => {
    const classes = await trackedKeywordClasses(
      prismaWith(null),
      APP,
      undefined,
    );
    expect(classes.get('k1')).toBe('competitorBrand');
    expect(classOf).toHaveBeenCalledWith(
      expect.objectContaining({ leaders: [leader] }),
    );
  });

  it("answers the owner's class without classifying", async () => {
    const classes = await trackedKeywordClasses(
      prismaWith('generic'),
      APP,
      undefined,
    );
    expect(classes.get('k1')).toBe('generic');
    expect(classOf).not.toHaveBeenCalled();
  });

  it('reads a phrase holding a tracked competitor brand as one', async () => {
    const prisma = {
      trackedKeyword: {
        findMany: jest.fn().mockResolvedValue(
          ['halyk', 'halyk переводы'].map((text, index) => ({
            keywordId: `k${index}`,
            keywordClass: null,
            active: true,
            keyword: { text, country: 'kz' },
          })),
        ),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    } as unknown as PrismaService;
    classOf.mockImplementation(({ text }: { text: string }) =>
      text === 'halyk' ? 'competitorBrand' : 'generic',
    );
    const classes = await trackedKeywordClasses(prisma, APP, 'kz');
    expect([...classes]).toEqual([
      ['k0', 'competitorBrand'],
      ['k1', 'competitorBrand'],
    ]);
  });
});
