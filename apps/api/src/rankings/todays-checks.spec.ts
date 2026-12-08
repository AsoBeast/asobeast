import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { PrismaService } from '../prisma/prisma.service';
import { TodaysChecks } from './todays-checks';

const TODAY = new Date('2026-12-07T00:00:00.000Z');

const build = (found: string[]) => {
  const workspace = new WorkspaceContext();
  const crossTenant = new CrossTenantAccess(workspace);
  const scopes: boolean[] = [];
  const findMany = jest.fn(() => {
    scopes.push(workspace.crossTenant);
    return Promise.resolve(found.map((appId) => ({ appId })));
  });
  const prisma = {
    keywordRanking: { findMany },
  } as unknown as PrismaService;
  return { checks: new TodaysChecks(prisma, crossTenant), findMany, scopes };
};

describe('TodaysChecks.coverAll', () => {
  it('answers true when every app has a row dated today', async () => {
    const { checks, findMany, scopes } = build(['a1', 'a2']);

    await expect(checks.coverAll('kw1', ['a1', 'a2'], TODAY)).resolves.toBe(
      true,
    );
    expect(findMany).toHaveBeenCalledWith({
      where: { keywordId: 'kw1', date: TODAY, appId: { in: ['a1', 'a2'] } },
      select: { appId: true },
    });
    expect(scopes).toEqual([true]);
  });

  it('answers false when one app has no row today', async () => {
    const { checks } = build(['a1']);

    await expect(checks.coverAll('kw1', ['a1', 'a2'], TODAY)).resolves.toBe(
      false,
    );
  });

  it('answers false for no app without a query', async () => {
    const { checks, findMany } = build([]);

    await expect(checks.coverAll('kw1', [], TODAY)).resolves.toBe(false);
    expect(findMany).not.toHaveBeenCalled();
  });
});
