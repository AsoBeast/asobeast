import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { addUtcDays } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { auditScoresOf, type StoredAuditScore } from './audit-scores.fixture';
import { PortfolioSignals } from './portfolio-signals.service';

const TODAY = '2026-07-13';

const daily = (
  newest: number,
  oldest: number,
  overall: number | null,
  rubricVersion?: string,
): StoredAuditScore[] =>
  Array.from({ length: oldest - newest + 1 }, (_, index) => ({
    date: addUtcDays(TODAY, -(newest + index)),
    overall,
    rubricVersion,
  }));

describe('PortfolioSignals', () => {
  let signals: PortfolioSignals;
  let scores: StoredAuditScore[];
  const actionGroupBy = jest.fn();

  beforeEach(async () => {
    actionGroupBy.mockReset();
    scores = [];

    const moduleRef = await Test.createTestingModule({
      providers: [
        PortfolioSignals,
        {
          provide: PrismaService,
          useValue: {
            actionItem: { groupBy: actionGroupBy },
            auditScore: auditScoresOf(() => scores),
          },
        },
      ],
    }).compile();
    signals = moduleRef.get(PortfolioSignals);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('counts open actions per app and priority', async () => {
    actionGroupBy.mockResolvedValue([
      { appId: 'app_1', priority: 'critical', _count: { _all: 1 } },
      { appId: 'app_1', priority: 'medium', _count: { _all: 4 } },
      { appId: 'app_2', priority: 'high', _count: { _all: 2 } },
    ]);

    const counts = await signals.actionCounts(['app_1', 'app_2']);

    expect(counts).toEqual(
      new Map([
        ['app_1', { open: 5, critical: 1, high: 0 }],
        ['app_2', { open: 2, critical: 0, high: 2 }],
      ]),
    );
  });

  it('returns null and logs when the count query fails', async () => {
    const error = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    actionGroupBy.mockRejectedValue(new Error('table missing'));

    await expect(signals.actionCounts(['app_1'])).resolves.toBeNull();
    expect(error).toHaveBeenCalledWith(
      'action counts unavailable',
      expect.any(Error),
    );
  });

  describe('auditTrend', () => {
    const trend = () =>
      signals.auditTrend('app_1', new Date(`${TODAY}T00:00:00Z`));

    it('has no trend without a stored score', async () => {
      await expect(trend()).resolves.toBeNull();
    });

    it('reports no audit delta when the baseline is the current score', async () => {
      scores = daily(0, 0, 64);
      await expect(trend()).resolves.toEqual({ current: 64, delta7d: null });
      scores = daily(9, 9, 64);
      await expect(trend()).resolves.toEqual({ current: 64, delta7d: null });
    });

    it('has no move once the newest score is a week old itself', async () => {
      scores = [...daily(7, 7, 48), ...daily(8, 8, 45)];
      await expect(trend()).resolves.toEqual({ current: 48, delta7d: null });
    });

    it('reports a real move under one set of rules, to the decimal', async () => {
      scores = [...daily(0, 6, 47.5), ...daily(7, 7, 39), ...daily(8, 30, 30)];
      await expect(trend()).resolves.toEqual({ current: 47.5, delta7d: 8.5 });
    });

    it.each([0, 1, 6])(
      'leaves the move out while the rules changed %i days ago',
      async (days) => {
        scores = [...daily(0, days, 48), ...daily(days + 1, 30, 54, 'v3')];
        await expect(trend()).resolves.toEqual({ current: 48, delta7d: null });
      },
    );

    it.each([7, 8])(
      'compares again once the rules changed %i days ago',
      async (days) => {
        scores = [...daily(0, days, 48), ...daily(days + 1, 30, 54, 'v3')];
        await expect(trend()).resolves.toEqual({ current: 48, delta7d: 0 });
      },
    );

    it('leaves the move out after two rule changes within two weeks', async () => {
      scores = [
        ...daily(0, 3, 48),
        ...daily(4, 9, 54, 'v3'),
        ...daily(10, 30, 60, 'v2'),
      ];
      await expect(trend()).resolves.toEqual({ current: 48, delta7d: null });
    });

    it('reaches past a downgrade to the last score of the same rules', async () => {
      scores = [
        ...daily(0, 4, 48),
        ...daily(5, 9, 54, 'v3'),
        ...daily(10, 20, 45),
      ];
      await expect(trend()).resolves.toEqual({ current: 48, delta7d: 3 });
    });

    it('bridges a gap of days up to two weeks and no longer', async () => {
      scores = [...daily(0, 2, 48), ...daily(13, 20, 45)];
      await expect(trend()).resolves.toEqual({ current: 48, delta7d: 3 });
      scores = [...daily(0, 2, 48), ...daily(14, 20, 45)];
      await expect(trend()).resolves.toEqual({ current: 48, delta7d: null });
    });

    it('passes over a day that has no score', async () => {
      scores = [...daily(0, 6, 48), ...daily(7, 7, null), ...daily(8, 8, 45)];
      await expect(trend()).resolves.toEqual({ current: 48, delta7d: 3 });
      scores = [...daily(0, 0, null), ...daily(1, 8, 45)];
      await expect(trend()).resolves.toEqual({ current: null, delta7d: null });
    });
  });
});
