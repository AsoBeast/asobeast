import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  OPERATOR_TABLES,
  SHARED_STORE_TABLES,
  TENANT_TABLES,
} from '../src/common/tenancy/tenant-tables';
import { PrismaService } from '../src/prisma/prisma.service';
import { obliterateQueues } from './obliterate-queues';

interface TableSecurity {
  relname: string;
  relrowsecurity: boolean;
  policies: bigint;
}

interface TablePolicy {
  table: string;
  policy: string;
  roles: string[];
  command: string;
  qual: string | null;
  check: string | null;
}

const APP_ROLE = 'asobeast_app';
const CROSS_TENANT_ROLE = 'asobeast_cross_tenant';
const WORKSPACE_COLUMN = '("workspaceId" = app_current_workspace())';
const THROUGH_APP = [
  'AppAnnotation',
  'AppSnapshot',
  'AuditInsight',
  'AuditScore',
  'CategoryRank',
  'ChangeEvent',
  'ListingText',
  'Review',
  'SuggestProbe',
  'TrackedKeyword',
];

const ownedThrough = (
  table: string,
  owner: string,
  alias: string,
  key: string,
) =>
  `(EXISTS ( SELECT 1 FROM "${owner}" ${alias} WHERE ((${alias}.id = "${table}"."${key}") AND (${alias}."workspaceId" = app_current_workspace()))))`;

const OWNER_CHECKS: Record<string, string> = {
  ...Object.fromEntries(
    THROUGH_APP.map((table) => [
      table,
      ownedThrough(table, 'App', 'a', 'appId'),
    ]),
  ),
  Workspace: '(id = app_current_workspace())',
  ApiToken: ownedThrough('ApiToken', 'User', 'u', 'userId'),
  AlertDelivery: `(${ownedThrough('AlertDelivery', 'Webhook', 'w', 'webhookId')} OR ${ownedThrough('AlertDelivery', 'EmailAlert', 'e', 'emailAlertId')})`,
};

const EVERY_ROW = {
  roles: [CROSS_TENANT_ROLE],
  command: 'ALL',
  qual: 'true',
  check: null,
};

const normalized = (sql: string | null) => sql?.replace(/\s+/g, ' ') ?? null;

describe('Row level security policies (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let security: Map<string, TableSecurity>;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    const rows = await prisma.$queryRaw<TableSecurity[]>`
      SELECT c.relname,
             c.relrowsecurity,
             count(p.polname) AS policies
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_policy p ON p.polrelid = c.oid
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      GROUP BY c.relname, c.relrowsecurity
    `;
    security = new Map(rows.map((row) => [row.relname, row]));
  });

  afterAll(async () => {
    await obliterateQueues(app);
    await app.close();
  });

  it.each(TENANT_TABLES)('protects %s with a policy', (table) => {
    const row = security.get(table);
    expect(row).toBeDefined();
    expect(row?.relrowsecurity).toBe(true);
    expect(Number(row?.policies)).toBeGreaterThan(0);
  });

  it.each(SHARED_STORE_TABLES)('leaves %s shared across tenants', (table) => {
    expect(security.get(table)?.relrowsecurity).toBe(false);
  });

  it.each(OPERATOR_TABLES)('reserves %s for operators', (table) => {
    const row = security.get(table);
    expect(row).toBeDefined();
    expect(row?.relrowsecurity).toBe(true);
    expect(Number(row?.policies)).toBeGreaterThan(0);
  });

  it('scopes the workspace check to the application role and opens cross-tenant work by role', async () => {
    const policies = await prisma.$queryRaw<TablePolicy[]>`
      SELECT tablename AS table, policyname AS policy, roles::text[] AS roles,
             cmd AS command, qual, with_check AS check
      FROM pg_policies
      WHERE schemaname = 'public'
      ORDER BY tablename, policyname
    `;
    const policiesFor = (table: string) =>
      policies
        .filter((row) => row.table === table)
        .map(({ policy, roles, command, qual, check }) => ({
          policy,
          roles,
          command,
          qual: normalized(qual),
          check,
        }));

    for (const table of TENANT_TABLES) {
      expect({ table, policies: policiesFor(table) }).toEqual({
        table,
        policies: [
          { ...EVERY_ROW, policy: 'cross_tenant' },
          {
            policy: 'tenant_isolation',
            roles: [APP_ROLE],
            command: 'ALL',
            qual: OWNER_CHECKS[table] ?? WORKSPACE_COLUMN,
            check: null,
          },
        ],
      });
    }
    for (const table of OPERATOR_TABLES) {
      expect({ table, policies: policiesFor(table) }).toEqual({
        table,
        policies: [{ ...EVERY_ROW, policy: 'operator_only' }],
      });
    }
  });

  it('classifies every table as tenant-owned, shared or operator-only', () => {
    const classified = new Set<string>([
      ...TENANT_TABLES,
      ...SHARED_STORE_TABLES,
      ...OPERATOR_TABLES,
      '_prisma_migrations',
    ]);
    const unclassified = [...security.keys()].filter(
      (table) => !classified.has(table),
    );
    expect(unclassified).toEqual([]);
  });
});
