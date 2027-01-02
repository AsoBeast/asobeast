import { CrossTenantAccess } from '../../src/common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../../src/common/tenancy/workspace-context';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createIsolationFixture, IsolationFixture } from './fixture';

interface PlanNode {
  'Node Type': string;
  'Index Name'?: string;
  'Index Cond'?: string;
  Plans?: PlanNode[];
}

const flatten = (node: PlanNode): PlanNode[] => [
  node,
  ...(node.Plans ?? []).flatMap(flatten),
];

describe('Tenant policies and query plans', () => {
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

  it("reads a workspace's alert feed through the workspace index", async () => {
    const since = new Date('2026-11-01T00:00:00.000Z');
    const nodes = await workspace.run(fixture.a.id, () =>
      prisma.withTransaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
        const [explained] = await tx.$queryRaw<
          { 'QUERY PLAN': [{ Plan: PlanNode }] }[]
        >`
          EXPLAIN (FORMAT JSON)
          SELECT id FROM "AlertEvent"
          WHERE "createdAt" >= ${since}
          ORDER BY "createdAt" DESC, id DESC
          LIMIT 101
        `;
        return flatten(explained['QUERY PLAN'][0].Plan);
      }),
    );

    const workspaceScan = nodes.find(
      (node) =>
        node['Index Name'] === 'AlertEvent_workspaceId_createdAt_id_idx',
    );

    expect(workspaceScan).toBeDefined();
    expect(workspaceScan?.['Index Cond']).toContain(
      `"workspaceId" = current_setting('app.workspace_id'`,
    );
  });

  it('checks the workspace of each row without calling a function of its own', async () => {
    const plan = await workspace.run(fixture.a.id, () =>
      prisma.withTransaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL enable_indexscan = off`;
        await tx.$executeRaw`SET LOCAL enable_bitmapscan = off`;
        return tx.$queryRaw`
          EXPLAIN (FORMAT JSON) SELECT position FROM "KeywordRanking"
        `;
      }),
    );

    expect(JSON.stringify(plan)).toContain(
      `\\"workspaceId\\" = current_setting('app.workspace_id'`,
    );
    expect(JSON.stringify(plan)).not.toContain('app_current_workspace');
  });

  it('runs cross-tenant work as its own role, which bypasses nothing', async () => {
    const [cross] = await crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      'the isolation suite reads the cross-tenant role on purpose',
      () => prisma.$queryRaw<{ role: string }[]>`SELECT current_user AS role`,
    );
    const [attributes] = await prisma.$queryRaw<
      { rolsuper: boolean; rolbypassrls: boolean }[]
    >`
      SELECT rolsuper, rolbypassrls FROM pg_roles
      WHERE rolname = 'asobeast_cross_tenant'
    `;

    expect(cross.role).toBe('asobeast_cross_tenant');
    expect(attributes).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it('never lets the connecting role inherit the cross-tenant policies', async () => {
    const grants = await prisma.$queryRaw<
      { inherits: boolean; canSet: boolean }[]
    >`
      SELECT m.inherit_option AS inherits, m.set_option AS "canSet"
      FROM pg_auth_members m
      JOIN pg_roles granted ON granted.oid = m.roleid
      JOIN pg_roles member ON member.oid = m.member
      WHERE granted.rolname = 'asobeast_cross_tenant'
        AND member.rolname = session_user
    `;

    expect(grants).toEqual([{ inherits: false, canSet: true }]);
  });

  it('never makes a workspace scope a member of the cross-tenant role', async () => {
    const [scoped] = await workspace.run(
      fixture.a.id,
      () =>
        prisma.$queryRaw<{ role: string; member: boolean }[]>`
          SELECT current_user AS role,
                 pg_has_role(current_user, 'asobeast_cross_tenant', 'MEMBER') AS member
        `,
    );

    expect(scoped).toEqual({ role: 'asobeast_app', member: false });
  });
});
