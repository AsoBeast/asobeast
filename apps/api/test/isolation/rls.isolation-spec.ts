import { Store } from '@prisma/client';
import { CrossTenantAccess } from '../../src/common/tenancy/cross-tenant-access';
import { TENANT_TABLES } from '../../src/common/tenancy/tenant-tables';
import { WorkspaceContext } from '../../src/common/tenancy/workspace-context';
import { DiscoveryCandidates } from '../../src/keyword-discovery/discovery-candidates.service';
import { DiscoveryPopularity } from '../../src/keyword-discovery/discovery-popularity.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { testDb } from '../helpers/test-db';
import {
  createIsolationFixture,
  IsolationFixture,
  IsolationWorkspace,
} from './fixture';

const SCOPED_TABLES = [
  'app',
  'appFolder',
  'reviewReplyTemplate',
  'appLocalization',
  'appSetup',
  'appSnapshot',
  'listingText',
  'snapshotScreenshot',
  'trackedKeyword',
  'keywordDiscovery',
  'keywordField',
  'listingTarget',
  'featuringSync',
  'keywordRanking',
  'categoryRank',
  'chartFollow',
  'changeEvent',
  'review',
  'auditScore',
  'actionItem',
  'actionEvent',
  'aiCall',
  'storeConnection',
  'storeReportRequest',
  'storeReportInstance',
  'storeFunnelDay',
  'storeFunnelPageDay',
  'storeFunnelSearchTerm',
  'webhook',
  'emailAlert',
  'user',
  'workspaceInvite',
] as const;

describe('Row level security', () => {
  let fixture: IsolationFixture;
  let prisma: PrismaService;
  let workspace: WorkspaceContext;
  let crossTenant: CrossTenantAccess;

  beforeAll(async () => {
    fixture = await createIsolationFixture();
    prisma = fixture.app.get(PrismaService);
    workspace = fixture.app.get(WorkspaceContext);
    crossTenant = fixture.app.get(CrossTenantAccess);
  }, 60_000);

  afterAll(() => fixture.close());

  const unscopedCount = (table: (typeof SCOPED_TABLES)[number]) =>
    (prisma[table] as { count: () => Promise<number> }).count();

  it.each(SCOPED_TABLES)(
    'returns no %s rows to a query with no workspace in scope',
    async (table) => {
      await expect(unscopedCount(table)).resolves.toBe(0);
    },
  );

  it.each(SCOPED_TABLES)(
    'returns fewer %s rows inside a workspace than the escape hatch sees',
    async (table) => {
      const scoped = await workspace.run(fixture.a.id, async () => {
        const count = await unscopedCount(table);
        return count;
      });
      const everything =
        await crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
          'the isolation suite counts every workspace on purpose',
          () => unscopedCount(table),
        );

      expect(scoped).toBeGreaterThan(0);
      expect(everything).toBeGreaterThan(scoped);
    },
  );

  it('answers a where-less findMany with one workspace only', async () => {
    const seen = await workspace.run(fixture.a.id, async () => {
      const rows = await prisma.app.findMany({ select: { workspaceId: true } });
      return rows;
    });

    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen.map((row) => row.workspaceId))).toEqual(
      new Set([fixture.a.id]),
    );
  });

  it('blocks a deliberately unscoped service query', async () => {
    const leaky = () => prisma.app.findMany({ select: { id: true } });

    const outsideAnyWorkspace = await leaky();
    const insideWorkspaceA = await workspace.run(fixture.a.id, async () => {
      const rows = await leaky();
      return rows;
    });

    expect(outsideAnyWorkspace).toEqual([]);
    expect(insideWorkspaceA.map((row) => row.id)).toContain(
      fixture.a.appleAppId,
    );
    expect(insideWorkspaceA.map((row) => row.id)).not.toContain(
      fixture.b.appleAppId,
    );
  });

  it('never crosses workspaces under interleaved concurrent reads', async () => {
    const read = (workspaceId: string, delayMs: number) =>
      workspace.run(workspaceId, async () => {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        const rows = await prisma.app.findMany({
          select: { workspaceId: true },
        });
        return new Set(rows.map((row) => row.workspaceId));
      });

    const results = await Promise.all([
      read(fixture.a.id, 0),
      read(fixture.b.id, 6),
      read(fixture.a.id, 12),
      read(fixture.b.id, 0),
      read(fixture.a.id, 6),
      read(fixture.b.id, 12),
      read(fixture.a.id, 3),
      read(fixture.b.id, 9),
    ]);

    expect(results).toEqual([
      new Set([fixture.a.id]),
      new Set([fixture.b.id]),
      new Set([fixture.a.id]),
      new Set([fixture.b.id]),
      new Set([fixture.a.id]),
      new Set([fixture.b.id]),
      new Set([fixture.a.id]),
      new Set([fixture.b.id]),
    ]);
  });

  it('leaves the shared search tables readable without a workspace', async () => {
    await expect(prisma.keyword.count()).resolves.toBeGreaterThan(0);
    await expect(prisma.serpEntry.count()).resolves.toBe(0);
    await expect(prisma.keywordMetric.count()).resolves.toBe(0);
  });

  it('keeps sessions out of reach of a workspace scope and of no scope at all', async () => {
    const everything =
      await crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
        'the isolation suite counts every session on purpose',
        () => prisma.session.count(),
      );
    const insideWorkspace = await workspace.run(fixture.a.id, () =>
      prisma.session.count(),
    );

    expect(everything).toBeGreaterThanOrEqual(2);
    expect(insideWorkspace).toBe(0);
    await expect(prisma.session.count()).resolves.toBe(0);
  });

  it('keeps the departure record out of reach of a workspace scope and of no scope at all', async () => {
    const recorded = await crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      'the isolation suite records a departure on purpose',
      () =>
        prisma.workspaceDeparture.create({
          data: {
            erasedOn: new Date('2026-11-15'),
            createdOn: new Date('2026-10-01'),
            requestedOn: new Date('2026-11-08'),
            stage: 'paying',
            plan: 'indie',
            everPaid: true,
            apps: 1,
            keywordMarkets: 4,
            members: 1,
          },
        }),
    );
    try {
      const insideWorkspace = await workspace.run(fixture.a.id, () =>
        prisma.workspaceDeparture.count(),
      );

      expect(insideWorkspace).toBe(0);
      await expect(prisma.workspaceDeparture.count()).resolves.toBe(0);
      await expect(
        workspace.run(fixture.a.id, () =>
          prisma.workspaceDeparture.deleteMany({}),
        ),
      ).resolves.toEqual({ count: 0 });
    } finally {
      await crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
        'the isolation suite removes the departure it recorded',
        () => prisma.workspaceDeparture.delete({ where: { id: recorded.id } }),
      );
    }
  });

  it('keeps a policy on every table the application calls tenant-owned', async () => {
    const rows = await prisma.$queryRaw<{ relname: string }[]>`
      SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_policy p ON p.polrelid = c.oid
      WHERE n.nspname = 'public' AND p.polname = 'tenant_isolation'
    `;

    expect(rows.map((row) => row.relname).sort()).toEqual([...TENANT_TABLES]);
  });

  it('pins the search path of every helper that enters a scope', async () => {
    const rows = await prisma.$queryRaw<
      { proname: string; proconfig: string[] | null }[]
    >`
      SELECT p.proname, p.proconfig
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname LIKE 'app\\_%'
      ORDER BY p.proname
    `;

    expect(rows).toEqual([
      { proname: 'app_current_workspace', proconfig: null },
      {
        proname: 'app_enter_cross_tenant',
        proconfig: ['search_path=pg_catalog'],
      },
      {
        proname: 'app_enter_workspace',
        proconfig: ['search_path=pg_catalog'],
      },
    ]);
  });

  it('reads the workspace of a policy past a search path that shadows the setting', async () => {
    const owner = testDb();
    const seen = await owner
      .$transaction(async (tx) => {
        await tx.$executeRaw`CREATE SCHEMA shadow`;
        await tx.$executeRaw`
          CREATE FUNCTION shadow.current_setting(text, boolean) RETURNS text
          LANGUAGE sql AS $$ SELECT 'another workspace' $$`;
        await tx.$executeRaw`
          SELECT set_config('app.workspace_id', ${fixture.a.id}, true),
            set_config('search_path', 'shadow, pg_catalog, public', true)`;
        const [row] = await tx.$queryRaw<
          { shadowed: string; policy: string }[]
        >`
          SELECT current_setting('app.workspace_id', true) AS shadowed,
            app_current_workspace() AS policy`;
        await tx.$executeRaw`DROP SCHEMA shadow CASCADE`;
        return row;
      })
      .finally(() => owner.$disconnect());

    expect(seen).toEqual({
      shadowed: 'another workspace',
      policy: fixture.a.id,
    });
  });

  it('runs a raw query as the application role, never as the owner', async () => {
    const [unscoped] = await prisma.$queryRaw<{ role: string }[]>`
      SELECT current_user AS role
    `;
    const [scoped] = await workspace.run(
      fixture.a.id,
      () =>
        prisma.$queryRaw<{ role: string; workspace: string }[]>`
        SELECT current_user AS role, app_current_workspace() AS workspace
      `,
    );

    expect(unscoped.role).toBe('asobeast_app');
    expect(scoped).toEqual({ role: 'asobeast_app', workspace: fixture.a.id });
  });

  it('returns no rows to a raw tenant-table read with no workspace in scope', async () => {
    const unscoped = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "App"
    `;
    const scoped = await workspace.run(
      fixture.a.id,
      () => prisma.$queryRaw<{ id: string }[]>`SELECT id FROM "App"`,
    );

    expect(unscoped).toEqual([]);
    expect(scoped.length).toBeGreaterThan(0);
    expect(scoped.map((row) => row.id)).not.toContain(fixture.b.appleAppId);
  });

  it('leaves the application role unable to shadow a policy helper', async () => {
    const [privileges] = await prisma.$queryRaw<{ canCreate: boolean }[]>`
      SELECT has_schema_privilege('asobeast_app', 'public', 'CREATE') AS "canCreate"
    `;
    const [role] = await prisma.$queryRaw<
      { rolsuper: boolean; rolbypassrls: boolean }[]
    >`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'asobeast_app'
    `;

    expect(privileges.canCreate).toBe(false);
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  describe('keyword discoveries', () => {
    const discoveryOf = (owner: IsolationWorkspace) => ({
      appId_keywordId: {
        appId: owner.appleAppId,
        keywordId: owner.discoveryKeywordId,
      },
    });

    it("never reads another workspace's discovery", async () => {
      const seen = await workspace.run(fixture.a.id, () =>
        prisma.keywordDiscovery.findMany({ select: { workspaceId: true } }),
      );

      expect(seen.length).toBeGreaterThan(0);
      expect(new Set(seen.map((row) => row.workspaceId))).toEqual(
        new Set([fixture.a.id]),
      );
      await expect(
        workspace.run(fixture.a.id, () =>
          prisma.keywordDiscovery.findUnique({ where: discoveryOf(fixture.b) }),
        ),
      ).resolves.toBeNull();
    });

    it("never changes or removes another workspace's discovery", async () => {
      const changed = await workspace.run(fixture.a.id, () =>
        prisma.keywordDiscovery.updateMany({
          where: { appId: fixture.b.appleAppId },
          data: { dismissedAt: new Date() },
        }),
      );
      const removed = await workspace.run(fixture.a.id, () =>
        prisma.keywordDiscovery.deleteMany({
          where: { appId: fixture.b.appleAppId },
        }),
      );
      const untouched =
        await crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
          'the isolation suite reads the other workspace on purpose',
          () =>
            prisma.keywordDiscovery.findUnique({
              where: discoveryOf(fixture.b),
              select: { dismissedAt: true },
            }),
        );

      expect(changed.count).toBe(0);
      expect(removed.count).toBe(0);
      expect(untouched).toEqual({ dismissedAt: null });
    });

    it('never proposes a phrase only another workspace tracks', async () => {
      const candidates = new DiscoveryCandidates(
        prisma,
        new DiscoveryPopularity(prisma),
      );
      const apple = await workspace.run(fixture.a.id, () =>
        prisma.app.findUniqueOrThrow({
          where: { id: fixture.a.appleAppId },
          select: {
            id: true,
            workspaceId: true,
            store: true,
            country: true,
            storeAppId: true,
          },
        }),
      );

      const peerText = 'workspace peer phrase';
      const peerKeyword = await fixture.db.keyword.create({
        data: { text: peerText, store: Store.APP_STORE, country: 'us' },
      });
      await fixture.db.trackedKeyword.create({
        data: {
          appId: fixture.a.competitorId,
          keywordId: peerKeyword.id,
          source: 'MANUAL',
        },
      });

      try {
        const proposed = await workspace.run(fixture.a.id, () =>
          candidates.forMarket(apple, 'us', 'Shared Fixture'),
        );

        expect(proposed.map(({ text }) => text)).not.toContain(
          `${fixture.b.id} only`,
        );
        expect(
          proposed
            .filter(({ source }) => source === 'portfolio')
            .map(({ text }) => text),
        ).toEqual([peerText]);
      } finally {
        await fixture.db.keyword.delete({ where: { id: peerKeyword.id } });
      }
    });

    it("refuses a discovery that names another workspace's app", async () => {
      await expect(
        workspace.run(fixture.a.id, () =>
          prisma.keywordDiscovery.create({
            data: {
              appId: fixture.b.appleAppId,
              workspaceId: fixture.a.id,
              keywordId: fixture.a.privateKeywordId,
              source: 'portfolio',
              relevance: 60,
            },
          }),
        ),
      ).rejects.toThrow('KeywordDiscovery_appId_workspaceId_fkey');
    });
  });
});
