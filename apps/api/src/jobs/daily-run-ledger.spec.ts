import { PrismaService } from '../prisma/prisma.service';
import { ABANDONED_CLAIM_MS, DailyRunLedger } from './daily-run-ledger';

describe('DailyRunLedger', () => {
  const now = new Date('2026-12-07T05:00:00.000Z');
  const day = new Date('2026-12-07T00:00:00.000Z');
  const abandoned = {
    fannedOutAt: null,
    startedAt: { lt: new Date(now.getTime() - ABANDONED_CLAIM_MS) },
  };

  const build = () => {
    const dailyRun = {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(0),
    };
    const ledger = new DailyRunLedger({
      dailyRun,
    } as unknown as PrismaService);
    return { ledger, dailyRun };
  };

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
});
