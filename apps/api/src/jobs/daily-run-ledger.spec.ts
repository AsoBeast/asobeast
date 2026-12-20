import { PrismaService } from '../prisma/prisma.service';
import { ABANDONED_CLAIM_MS, DailyRunLedger } from './daily-run-ledger';

describe('DailyRunLedger', () => {
  const now = new Date('2026-12-07T05:00:00.000Z');
  const day = new Date('2026-12-07T00:00:00.000Z');
  const abandoned = {
    fannedOutAt: null,
    completedAt: null,
    startedAt: { lt: new Date(now.getTime() - ABANDONED_CLAIM_MS) },
  };

  const build = () => {
    const dailyRun = {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      aggregate: jest
        .fn()
        .mockResolvedValue({ _min: { date: new Date('2026-01-01') } }),
    };
    const ledger = new DailyRunLedger({
      dailyRun,
    } as unknown as PrismaService);
    return { ledger, dailyRun };
  };

  describe('isCompleted', () => {
    it.each([
      [1, true],
      [0, false],
    ])('reads %i finished rows of the day as %s', async (rows, expected) => {
      const { ledger, dailyRun } = build();
      dailyRun.count.mockResolvedValue(rows);

      await expect(ledger.isCompleted('2026-12-07')).resolves.toBe(expected);
      expect(dailyRun.count).toHaveBeenCalledWith({
        where: { date: day, completedAt: { not: null } },
      });
    });
  });

  describe('claim', () => {
    it('claims a day nobody claimed', async () => {
      const { ledger, dailyRun } = build();

      await expect(ledger.claim('2026-12-07', 'job-1', now)).resolves.toBe(
        true,
      );
      expect(dailyRun.createMany).toHaveBeenCalledWith({
        data: [{ date: day, claimedBy: 'job-1', startedAt: now }],
        skipDuplicates: true,
      });
      expect(dailyRun.updateMany).not.toHaveBeenCalled();
    });

    it('takes back its own claim or one abandoned before fanning out', async () => {
      const { ledger, dailyRun } = build();
      dailyRun.createMany.mockResolvedValue({ count: 0 });

      await expect(ledger.claim('2026-12-07', 'job-1', now)).resolves.toBe(
        true,
      );
      expect(dailyRun.updateMany).toHaveBeenCalledWith({
        where: { date: day, OR: [{ claimedBy: 'job-1' }, abandoned] },
        data: { claimedBy: 'job-1', startedAt: now },
      });
    });

    it('loses to a fresh claim of another job', async () => {
      const { ledger, dailyRun } = build();
      dailyRun.createMany.mockResolvedValue({ count: 0 });
      dailyRun.updateMany.mockResolvedValue({ count: 0 });

      await expect(ledger.claim('2026-12-07', 'job-2', now)).resolves.toBe(
        false,
      );
    });
  });

  describe('adopt', () => {
    it('records the run an earlier version fanned out', async () => {
      const { ledger, dailyRun } = build();
      const timestamp = Date.UTC(2026, 11, 7, 3);
      const finishedOn = Date.UTC(2026, 11, 7, 4);

      await expect(
        ledger.adopt('2026-12-07', { timestamp, finishedOn }),
      ).resolves.toBe(true);
      expect(dailyRun.createMany).toHaveBeenCalledWith({
        data: [
          {
            date: day,
            claimedBy: 'daily-complete~2026-12-07',
            startedAt: new Date(timestamp),
            fannedOutAt: new Date(timestamp),
            completedAt: new Date(finishedOn),
          },
        ],
        skipDuplicates: true,
      });
    });

    it('leaves an unfinished earlier run open and a recorded day as it is', async () => {
      const { ledger, dailyRun } = build();
      dailyRun.createMany.mockResolvedValue({ count: 0 });

      await expect(
        ledger.adopt('2026-12-07', { timestamp: Date.UTC(2026, 11, 7, 3) }),
      ).resolves.toBe(false);
      const [{ data }] = dailyRun.createMany.mock.calls[0] as [
        { data: { completedAt: Date | null }[] },
      ];
      expect(data[0].completedAt).toBeNull();
    });
  });

  describe('isOpen', () => {
    it('is open while no claim holds the day', async () => {
      const { ledger, dailyRun } = build();

      await expect(ledger.isOpen('2026-12-07', now)).resolves.toBe(true);
      expect(dailyRun.count).toHaveBeenCalledWith({
        where: { date: day, NOT: abandoned },
      });
    });

    it('is closed while a claim holds the day', async () => {
      const { ledger, dailyRun } = build();
      dailyRun.count.mockResolvedValue(1);

      await expect(ledger.isOpen('2026-12-07', now)).resolves.toBe(false);
    });
  });

  it('records the fan out and the completion on the day', async () => {
    const { ledger, dailyRun } = build();
    const later = new Date('2026-12-07T06:00:00.000Z');

    await ledger.markFannedOut('2026-12-07', now);
    await ledger.markCompleted('2026-12-07', later);

    expect(dailyRun.updateMany).toHaveBeenNthCalledWith(1, {
      where: { date: day },
      data: { fannedOutAt: now },
    });
    expect(dailyRun.updateMany).toHaveBeenNthCalledWith(2, {
      where: { date: day },
      data: { completedAt: later },
    });
  });

  describe('days', () => {
    it('answers no days for a range that starts after today', async () => {
      const { ledger, dailyRun } = build();

      await expect(
        ledger.days({ from: '2026-12-10', to: '2026-12-20' }, now),
      ).resolves.toEqual({ days: [] });
      expect(dailyRun.findMany).not.toHaveBeenCalled();
    });

    it('counts the default range back from today when it ends later', async () => {
      const { ledger, dailyRun } = build();

      const { days } = await ledger.days({ to: '2026-12-31' }, now);

      expect(dailyRun.findMany).toHaveBeenCalledWith({
        where: {
          date: {
            gte: new Date('2026-11-08T00:00:00.000Z'),
            lte: day,
          },
        },
      });
      expect(days).toHaveLength(29);
      expect(days.at(-1)?.date).toBe('2026-12-06');
    });

    it('bounds the span it can answer, not the span asked for', async () => {
      const { ledger } = build();

      const { days } = await ledger.days(
        { from: '2026-02-10', to: '2027-03-01' },
        now,
      );

      expect(days.at(-1)?.date).toBe('2026-12-06');
    });
  });
});
