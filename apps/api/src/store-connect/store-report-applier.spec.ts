import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { Logger } from '@nestjs/common';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { PrismaService } from '../prisma/prisma.service';
import type { AscAnalyticsApi, AscSegment } from './asc-analytics-api';
import { StoreReportApplier } from './store-report-applier';
import {
  FUNNEL_UPSERT_BATCH,
  reportTransaction,
  repivotDays,
} from './store-funnel-rows';

const HEADER =
  'Date\tApp Apple Identifier\tEvent\tPage Type\tSource Type\tEngagement Type\tTerritory\tCounts\tUnique Counts\n';
const DETAILED_HEADER =
  'Date\tApp Apple Identifier\tEvent\tPage Type\tSource Type\tEngagement Type\tTerritory\tPage Title\tCounts\tUnique Counts\n';
type RawStatement = { sql: string; values: unknown[] };
const rawStatements = (tx: { $executeRaw: jest.Mock }): RawStatement[] =>
  tx.$executeRaw.mock.calls.map(([statement]) => statement as RawStatement);
const first = gzipSync(
  Buffer.from(
    `${HEADER}2026-09-10\t1\tImpression\tNo page\tApp Store search\t\tUnited States\t10\t8\n`,
  ),
);
const second = gzipSync(
  Buffer.from(
    '2026-09-10\t1\tImpression\tNo page\tApp Store search\t\tAtlantis\t4\t4\n',
  ),
);

const segment = (id: string, bytes: Buffer, checksum: string): AscSegment => ({
  id,
  checksum,
  sizeInBytes: bytes.length,
  url: `https://example.test/${id}`,
});

const PRISMA_DEFAULT_TIMEOUT_MS = 5000;

const reportOf = (rows: number) =>
  gzipSync(
    Buffer.from(
      HEADER +
        Array.from(
          { length: rows },
          (_, row) =>
            `2026-09-10\t1\tImpression\tNo page\tApp Store search\t\tTerritory ${row}\t10\t8\n`,
        ).join(''),
    ),
  );

const md5 = (bytes: Buffer) => createHash('md5').update(bytes).digest('hex');

function build(checksums: [string, string]) {
  const segments = [
    segment('a', first, checksums[0]),
    segment('b', second, checksums[1]),
  ];
  const api = {
    segments: jest.fn().mockResolvedValue(segments),
    download: jest.fn((each: AscSegment) =>
      Promise.resolve(each.id === 'a' ? first : second),
    ),
  };
  const tx = {
    storeReportInstance: {
      upsert: jest.fn().mockResolvedValue({ id: 'instance_1' }),
      update: jest.fn().mockResolvedValue({}),
    },
    storeReportRequest: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $executeRaw: jest.fn().mockResolvedValue(2),
  };
  const prisma = {
    withTransaction: jest.fn((run: (client: typeof tx) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const applier = new StoreReportApplier(
    prisma as unknown as PrismaService,
    { require: () => 'ws_1' } as unknown as WorkspaceContext,
  );
  const pending = {
    requestId: 'req_1',
    appId: 'app_1',
    variant: 'standard' as const,
    instance: {
      id: 'i1',
      granularity: 'DAILY' as const,
      processingDate: '2026-09-12',
    },
  };
  return { applier, api, tx, prisma, pending };
}

describe('StoreReportApplier', () => {
  it('stores the raw gzip of every segment concatenated and the segment count', async () => {
    const { applier, api, tx, pending } = build([md5(first), md5(second)]);

    const applied = await applier.apply(
      api as unknown as AscAnalyticsApi,
      pending,
    );

    expect(applied).toEqual({ rows: 2, unresolved: ['Atlantis'] });
    const [{ create }] = tx.storeReportInstance.upsert.mock.calls[0] as [
      { create: { raw: Buffer; segments: number; workspaceId: string } },
    ];
    expect(create.raw).toEqual(Buffer.concat([first, second]));
    expect(create.segments).toBe(2);
    expect(create.workspaceId).toBe('ws_1');
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(rawStatements(tx)[0].sql).toContain('INSERT INTO "StoreFunnelDay"');
    expect(rawStatements(tx)[0].sql).not.toContain('NOT EXISTS');
    expect(
      rawStatements(tx).filter((statement) =>
        statement.sql.toUpperCase().includes('DELETE'),
      ),
    ).toHaveLength(0);
  });

  it('gives the transaction time for every upsert batch instead of the default five seconds', async () => {
    const timeoutFor = async (rows: number) => {
      const report = reportOf(rows);
      const { applier, api, tx, prisma, pending } = build([
        md5(first),
        md5(second),
      ]);
      api.segments.mockResolvedValue([segment('r', report, md5(report))]);
      api.download.mockResolvedValue(report);

      await applier.apply(api as unknown as AscAnalyticsApi, pending);

      const [, options] = prisma.withTransaction.mock.calls[0] as unknown as [
        unknown,
        { timeout?: number } | undefined,
      ];
      return { timeout: options?.timeout ?? 0, statements: tx.$executeRaw };
    };

    const small = await timeoutFor(1);
    const large = await timeoutFor(FUNNEL_UPSERT_BATCH * 4);

    expect(large.statements).toHaveBeenCalledTimes(4);
    expect(small.timeout).toBeGreaterThan(PRISMA_DEFAULT_TIMEOUT_MS);
    expect(large.timeout).toBeGreaterThan(small.timeout);
  });

  it('restarts the retention of an instance downloaded again', async () => {
    const { applier, api, tx, pending } = build([md5(first), md5(second)]);

    await applier.apply(api as unknown as AscAnalyticsApi, pending);

    const [{ update }] = tx.storeReportInstance.upsert.mock.calls[0] as [
      { update: { fetchedAt?: Date } },
    ];
    expect(update.fetchedAt).toBeInstanceOf(Date);
  });

  it('advances the last processing date and marks the instance applied inside the transaction', async () => {
    const { applier, api, tx, pending } = build([md5(first), md5(second)]);

    await applier.apply(api as unknown as AscAnalyticsApi, pending);

    const processingDate = new Date('2026-09-12T00:00:00.000Z');
    expect(tx.storeReportRequest.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'req_1',
        OR: [
          { lastProcessingDate: null },
          { lastProcessingDate: { lt: processingDate } },
        ],
      },
      data: { lastProcessingDate: processingDate },
    });
    expect(tx.storeReportInstance.update).toHaveBeenCalledWith({
      where: { id: 'instance_1' },
      data: { appliedAt: expect.any(Date) as Date },
    });
  });

  it('logs a checksum mismatch and still applies the instance', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { applier, api, tx, pending } = build(['0'.repeat(32), md5(second)]);

    await applier.apply(api as unknown as AscAnalyticsApi, pending);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('checksum'));
    expect(tx.storeReportRequest.updateMany).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('leaves the processing date alone when the transaction fails', async () => {
    const { applier, api, tx, pending } = build([md5(first), md5(second)]);
    tx.$executeRaw.mockRejectedValue(new Error('deadlock'));

    await expect(
      applier.apply(api as unknown as AscAnalyticsApi, pending),
    ).rejects.toThrow('deadlock');
    expect(tx.storeReportRequest.updateMany).not.toHaveBeenCalled();
  });

  it('writes a detailed instance into page rows after clearing matching unsplit rows and advances its own processing date', async () => {
    const detailed = gzipSync(
      Buffer.from(
        `${DETAILED_HEADER}2026-09-10\t1\tImpression\tProduct page\tApp Store search\t\tUnited States\tSummer sale\t10\t8\n`,
      ),
    );
    const { applier, api, tx, pending } = build([md5(first), md5(second)]);
    api.segments.mockResolvedValue([segment('d', detailed, md5(detailed))]);
    api.download.mockResolvedValue(detailed);

    const applied = await applier.apply(api as unknown as AscAnalyticsApi, {
      ...pending,
      variant: 'detailed',
    });

    expect(applied.rows).toBe(1);
    const calls = rawStatements(tx);
    const deletes = calls.filter((statement) =>
      statement.sql.includes('DELETE FROM "StoreFunnelPageDay"'),
    );
    const inserts = calls.filter((statement) =>
      statement.sql.includes('INSERT INTO "StoreFunnelPageDay"'),
    );
    expect(deletes).toHaveLength(1);
    expect(inserts).toHaveLength(1);
    expect(calls[0]).toBe(deletes[0]);
    expect(calls[1]).toBe(inserts[0]);
    expect(deletes[0].sql).toContain('"processingDate" <= ?::date');
    expect(deletes[0].sql).not.toContain('"sourceType"');
    expect(deletes[0].sql).not.toContain("'all'");
    expect(deletes[0].sql).not.toContain('"workspaceId"');
    expect(deletes[0].sql).not.toContain('Summer sale');
    expect(deletes[0].sql).not.toContain('United States');
    expect(deletes[0].sql).not.toContain('app_1');
    expect(deletes[0].values).toEqual([
      'app_1',
      new Date('2026-09-12T00:00:00.000Z'),
      new Date('2026-09-10T00:00:00.000Z'),
      'United States',
      'Summer sale',
    ]);
    expect(inserts[0].sql).toContain('"StoreFunnelPageDay"');
    expect(inserts[0].sql).toContain('"sourceType"');
    expect(inserts[0].sql).toContain('NOT EXISTS');
    expect(inserts[0].sql).toContain('stored."appId" = incoming."appId"');
    expect(inserts[0].sql).toContain(
      'stored."pageTitle" = incoming."pageTitle"',
    );
    expect(inserts[0].sql).toContain(
      'stored."processingDate" > incoming."processingDate"',
    );
    expect(inserts[0].sql).toContain(
      'ON CONFLICT ("appId", "date", "territory", "pageTitle", "sourceType")',
    );
    expect(inserts[0].sql).toContain(
      'WHERE "StoreFunnelPageDay"."processingDate" <= EXCLUDED."processingDate"',
    );
    expect(tx.storeReportRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          detailedLastProcessingDate: new Date('2026-09-12T00:00:00.000Z'),
        },
      }),
    );
  });

  it('produces no delete statement for a standard instance', async () => {
    const { applier, api, tx, pending } = build([md5(first), md5(second)]);

    await applier.apply(api as unknown as AscAnalyticsApi, pending);

    const deletes = rawStatements(tx).filter((statement) =>
      statement.sql.toUpperCase().includes('DELETE'),
    );
    expect(deletes).toHaveLength(0);
  });

  it('emits one delete statement naming a page key once when written under two sources', async () => {
    const detailed = gzipSync(
      Buffer.from(
        `${DETAILED_HEADER}` +
          '2026-09-10\t1\tPage view\tProduct page\tApp Store search\t\tUnited States\tDefault product page\t10\t8\n' +
          '2026-09-10\t1\tPage view\tStore sheet\tApp referrer\t\tUnited States\tDefault product page\t4\t3\n',
      ),
    );
    const { applier, api, tx, pending } = build([md5(first), md5(second)]);
    api.segments.mockResolvedValue([segment('d2', detailed, md5(detailed))]);
    api.download.mockResolvedValue(detailed);

    const applied = await applier.apply(api as unknown as AscAnalyticsApi, {
      ...pending,
      variant: 'detailed',
    });

    expect(applied.rows).toBe(2);
    const calls = rawStatements(tx);
    const deletes = calls.filter((statement) =>
      statement.sql.includes('DELETE FROM "StoreFunnelPageDay"'),
    );
    const inserts = calls.filter((statement) =>
      statement.sql.includes('INSERT INTO "StoreFunnelPageDay"'),
    );
    expect(deletes).toHaveLength(1);
    expect(inserts).toHaveLength(1);
    expect(calls[0]).toBe(deletes[0]);
    expect(
      deletes[0].values.filter((value) => value === 'Default product page'),
    ).toHaveLength(1);
    expect(
      deletes[0].values.filter((value) => value === 'United States'),
    ).toHaveLength(1);
    expect(
      deletes[0].values.filter(
        (value) =>
          value instanceof Date &&
          value.getTime() === new Date('2026-09-10T00:00:00.000Z').getTime(),
      ),
    ).toHaveLength(1);
    expect(inserts[0].values).toEqual(
      expect.arrayContaining(['search', 'referrer']),
    );
  });

  it('batches detailed delete statements by distinct page key and skips empty reports', async () => {
    const empty = gzipSync(Buffer.from(DETAILED_HEADER));
    const firstRun = build([md5(first), md5(second)]);
    firstRun.api.segments.mockResolvedValue([segment('d0', empty, md5(empty))]);
    firstRun.api.download.mockResolvedValue(empty);

    const emptyApplied = await firstRun.applier.apply(
      firstRun.api as unknown as AscAnalyticsApi,
      { ...firstRun.pending, variant: 'detailed' },
    );

    expect(emptyApplied.rows).toBe(0);
    expect(rawStatements(firstRun.tx)).toHaveLength(0);

    const count = FUNNEL_UPSERT_BATCH + 1;
    const lines = Array.from(
      { length: count },
      (_, index) =>
        `2026-09-10\t1\tPage view\tProduct page\tApp Store search\t\tTerritory ${index}\tPage ${index}\t10\t8\n` +
        `2026-09-10\t1\tPage view\tProduct page\tApp Store browse\t\tTerritory ${index}\tPage ${index}\t5\t4\n`,
    ).join('');
    const detailed = gzipSync(Buffer.from(`${DETAILED_HEADER}${lines}`));
    const batched = build([md5(first), md5(second)]);
    batched.api.segments.mockResolvedValue([
      segment('d3', detailed, md5(detailed)),
    ]);
    batched.api.download.mockResolvedValue(detailed);

    const applied = await batched.applier.apply(
      batched.api as unknown as AscAnalyticsApi,
      { ...batched.pending, variant: 'detailed' },
    );

    expect(applied.rows).toBe(count * 2);
    const calls = rawStatements(batched.tx);
    const deletes = calls.filter((statement) =>
      statement.sql.includes('DELETE FROM "StoreFunnelPageDay"'),
    );
    const firstInsert = calls.findIndex((statement) =>
      statement.sql.includes('INSERT INTO "StoreFunnelPageDay"'),
    );
    const lastDelete = calls.reduce(
      (last, statement, index) =>
        statement.sql.includes('DELETE FROM "StoreFunnelPageDay"')
          ? index
          : last,
      -1,
    );
    expect(deletes).toHaveLength(2);
    expect(
      deletes[0].values.filter((value) =>
        String(value).startsWith('Territory '),
      ),
    ).toHaveLength(FUNNEL_UPSERT_BATCH);
    expect(
      deletes[1].values.filter((value) =>
        String(value).startsWith('Territory '),
      ),
    ).toHaveLength(1);
    expect(lastDelete).toBeLessThan(firstInsert);
  });

  it('skips any transaction when repivoting a standard report', async () => {
    const { applier, prisma, tx } = build([md5(first), md5(second)]);

    const applied = await applier.repivot({
      appId: 'app_1',
      processingDate: '2026-09-12',
      raws: [Buffer.concat([first, second])],
    });

    expect(applied).toEqual({ rows: 0, unresolved: [] });
    expect(prisma.withTransaction).not.toHaveBeenCalled();
    expect(tx.storeReportInstance.upsert).not.toHaveBeenCalled();
    expect(tx.storeReportInstance.update).not.toHaveBeenCalled();
    expect(tx.storeReportRequest.updateMany).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('skips any transaction when none of the stored reports of a day has the page title column', async () => {
    const { applier, prisma, tx } = build([md5(first), md5(second)]);

    const applied = await applier.repivot({
      appId: 'app_1',
      processingDate: '2026-09-12',
      raws: [Buffer.concat([first, second]), first],
    });

    expect(applied).toEqual({ rows: 0, unresolved: [] });
    expect(prisma.withTransaction).not.toHaveBeenCalled();
    expect(tx.storeReportInstance.upsert).not.toHaveBeenCalled();
    expect(tx.storeReportInstance.update).not.toHaveBeenCalled();
    expect(tx.storeReportRequest.updateMany).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('repivots a stored detailed report in one transaction with deletes before upserts and touches neither instance nor request', async () => {
    const detailed = gzipSync(
      Buffer.from(
        `${DETAILED_HEADER}` +
          '2026-09-10\t1\tPage view\tProduct page\tApp Store search\t\tUnited States\tDefault product page\t300\t250\n' +
          '2026-09-10\t1\tPage view\tStore sheet\tApp referrer\t\tUnited States\tDefault product page\t12\t11\n',
      ),
    );
    const { applier, prisma, tx } = build([md5(first), md5(second)]);

    const applied = await applier.repivot({
      appId: 'app_1',
      processingDate: '2026-09-12',
      raws: [detailed],
    });

    expect(applied).toEqual({ rows: 2, unresolved: [] });
    expect(prisma.withTransaction).toHaveBeenCalledTimes(1);
    const calls = rawStatements(tx);
    const deletes = calls.filter((statement) =>
      statement.sql.includes('DELETE FROM "StoreFunnelPageDay"'),
    );
    const inserts = calls.filter((statement) =>
      statement.sql.includes('INSERT INTO "StoreFunnelPageDay"'),
    );
    expect(deletes).toHaveLength(1);
    expect(inserts).toHaveLength(1);
    expect(calls[0]).toBe(deletes[0]);
    expect(calls[1]).toBe(inserts[0]);
    expect(deletes[0].sql).toContain('"processingDate" <= ?::date');
    expect(deletes[0].sql).not.toContain('"sourceType"');
    expect(deletes[0].values).toEqual([
      'app_1',
      new Date('2026-09-12T00:00:00.000Z'),
      new Date('2026-09-10T00:00:00.000Z'),
      'United States',
      'Default product page',
    ]);
    expect(inserts[0].sql).toContain('NOT EXISTS');
    expect(inserts[0].sql).toContain('stored."appId" = incoming."appId"');
    expect(inserts[0].sql).toContain(
      'stored."pageTitle" = incoming."pageTitle"',
    );
    expect(tx.storeReportInstance.upsert).not.toHaveBeenCalled();
    expect(tx.storeReportInstance.update).not.toHaveBeenCalled();
    expect(tx.storeReportRequest.updateMany).not.toHaveBeenCalled();
  });

  it('repivots every detailed report of a day in one transaction, in the given order', async () => {
    const standard = Buffer.concat([first, second]);
    const detailedA = gzipSync(
      Buffer.from(
        `${DETAILED_HEADER}` +
          '2026-09-10\t1\tPage view\tProduct page\tApp Store search\t\tUnited States\tDefault product page\t300\t250\n' +
          '2026-09-10\t1\tPage view\tProduct page\tApp Store search\t\tAtlantis\tDefault product page\t5\t4\n',
      ),
    );
    const detailedB = gzipSync(
      Buffer.from(
        `${DETAILED_HEADER}` +
          '2026-09-10\t1\tPage view\tProduct page\tApp Store browse\t\tUnited States\tSummer sale\t100\t90\n' +
          '2026-09-10\t1\tPage view\tProduct page\tApp Store search\t\tAtlantis\tSummer sale\t3\t2\n' +
          '2026-09-10\t1\tPage view\tProduct page\tApp Store search\t\tLemuria\tSummer sale\t2\t1\n',
      ),
    );
    const { applier, prisma, tx } = build([md5(first), md5(second)]);

    const applied = await applier.repivot({
      appId: 'app_1',
      processingDate: '2026-09-12',
      raws: [standard, detailedA, standard, detailedB],
    });

    expect(applied).toEqual({
      rows: 5,
      unresolved: ['Atlantis', 'Lemuria'],
    });
    expect(prisma.withTransaction).toHaveBeenCalledTimes(1);
    const calls = rawStatements(tx);
    expect(calls).toHaveLength(4);
    expect(calls[0].sql).toContain('DELETE FROM "StoreFunnelPageDay"');
    expect(calls[0].values).toContain('Default product page');
    expect(calls[0].values).not.toContain('Summer sale');
    expect(calls[1].sql).toContain('INSERT INTO "StoreFunnelPageDay"');
    expect(calls[1].values).toContain('Default product page');
    expect(calls[1].values).not.toContain('Summer sale');
    expect(calls[2].sql).toContain('DELETE FROM "StoreFunnelPageDay"');
    expect(calls[2].values).toContain('Summer sale');
    expect(calls[2].values).not.toContain('Default product page');
    expect(calls[3].sql).toContain('INSERT INTO "StoreFunnelPageDay"');
    expect(calls[3].values).toContain('Summer sale');
    expect(calls[3].values).not.toContain('Default product page');
    const [, options] = prisma.withTransaction.mock.calls[0] as unknown as [
      unknown,
      { timeout?: number } | undefined,
    ];
    expect(options).toEqual({
      timeout: reportTransaction(2).timeout + reportTransaction(3).timeout,
    });
  });

  it('writes nothing of a day when a later report cannot be read', async () => {
    const detailedA = gzipSync(
      Buffer.from(
        `${DETAILED_HEADER}` +
          '2026-09-10\t1\tPage view\tProduct page\tApp Store search\t\tUnited States\tDefault product page\t300\t250\n',
      ),
    );
    const detailedB = gzipSync(
      Buffer.from(
        `${DETAILED_HEADER}` +
          '2026-09-10\t1\tPage view\tProduct page\tApp Store search\t\tUnited States\tDefault product page\t310\t260\n',
      ),
    );
    const truncated = detailedB.subarray(0, 30);
    const { applier, prisma, tx } = build([md5(first), md5(second)]);

    await expect(
      applier.repivot({
        appId: 'app_1',
        processingDate: '2026-09-12',
        raws: [detailedA, truncated],
      }),
    ).rejects.toThrow();
    expect(prisma.withTransaction).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });
});

describe('repivotDays', () => {
  it('selects app days whose unsplit page rows have a stored daily instance, with a limit and no raw or workspaceId', () => {
    const query = repivotDays(100, null);

    expect(query.sql).toContain('"StoreReportInstance"');
    expect(query.sql).toContain('"StoreFunnelPageDay"');
    expect(query.sql).toContain('EXISTS');
    expect(query.sql).toMatch(
      /i\."appId"\s*=\s*p\."appId"[\s\S]*i\."processingDate"\s*=\s*p\."processingDate"/,
    );
    expect(query.sql).toContain("'DAILY'");
    expect(query.sql).toContain("'all'");
    expect(query.sql).toContain('GROUP BY');
    expect(query.sql).toContain('ORDER BY p."processingDate" DESC, p."appId"');
    expect(query.sql).toContain('LIMIT');
    expect(query.sql).not.toContain('p."processingDate" <');
    expect(query.sql).not.toContain('p."appId" >');
    expect(query.sql).not.toContain('"workspaceId"');
    expect(query.sql).not.toContain('raw');
    expect(query.values).toEqual([100]);
  });

  it('adds the descending date and ascending appId keyset predicate when given a cursor', () => {
    const query = repivotDays(25, {
      appId: 'app_2',
      processingDate: '2026-09-10',
    });

    expect(query.sql).toMatch(
      /AND \(p\."processingDate" < \?::date\s+OR \(p\."processingDate" = \?::date AND p\."appId" > \?\)\)/,
    );
    expect(query.sql).toContain('ORDER BY p."processingDate" DESC, p."appId"');
    expect(query.values).toEqual([
      new Date('2026-09-10T00:00:00.000Z'),
      new Date('2026-09-10T00:00:00.000Z'),
      'app_2',
      25,
    ]);
  });
});
