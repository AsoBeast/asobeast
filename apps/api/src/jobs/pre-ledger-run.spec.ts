import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { PrismaService } from '../prisma/prisma.service';
import { PreLedgerRun } from './pre-ledger-run';

describe('PreLedgerRun', () => {
  const day = new Date('2026-12-07T00:00:00.000Z');
  const slot = new Date('2026-12-07T03:00:00.000Z');

  const build = () => {
    const dailyRun = { findFirst: jest.fn().mockResolvedValue(null) };
    const keywordRanking = {
      findFirst: jest.fn().mockResolvedValue({ date: day }),
    };
    const crossTenant = {
      becauseThisWorkIsNotOwnedByOneWorkspace: jest.fn(
        (_why: string, work: () => Promise<unknown>) => work(),
      ),
    };
    const run = new PreLedgerRun(
      { dailyRun, keywordRanking } as unknown as PrismaService,
      crossTenant as unknown as CrossTenantAccess,
    );
    return { run, dailyRun, keywordRanking, crossTenant };
  };

  it('finds the run of an instance with history that checked after the slot', async () => {
    const { run, keywordRanking, crossTenant } = build();

    await expect(run.ranOn('2026-12-07', slot)).resolves.toBe(true);
    expect(keywordRanking.findFirst).toHaveBeenCalledWith({
      where: { date: { lt: day } },
      select: { date: true },
    });
    expect(keywordRanking.findFirst).toHaveBeenCalledWith({
      where: { date: day, createdAt: { gte: slot } },
      select: { date: true },
    });
    expect(
      crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace,
    ).toHaveBeenCalledTimes(1);
  });

  it('finds no run when nothing was checked after the slot', async () => {
    const { run, keywordRanking } = build();
    keywordRanking.findFirst.mockImplementation(
      ({ where }: { where: { createdAt?: unknown } }) =>
        Promise.resolve(where.createdAt ? null : { date: day }),
    );

    await expect(run.ranOn('2026-12-07', slot)).resolves.toBe(false);
  });

  it('finds no run on an instance with no checks before the day', async () => {
    const { run, keywordRanking } = build();
    keywordRanking.findFirst.mockImplementation(
      ({ where }: { where: { createdAt?: unknown } }) =>
        Promise.resolve(where.createdAt ? { date: day } : null),
    );

    await expect(run.ranOn('2026-12-07', slot)).resolves.toBe(false);
  });

  it('reads no rankings once the ledger has recorded a run', async () => {
    const { run, dailyRun, keywordRanking } = build();
    dailyRun.findFirst.mockResolvedValue({ date: day });

    await expect(run.ranOn('2026-12-07', slot)).resolves.toBe(false);
    expect(keywordRanking.findFirst).not.toHaveBeenCalled();
  });
});
