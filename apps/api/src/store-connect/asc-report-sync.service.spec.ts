import { UnrecoverableError } from 'bullmq';
import { Logger } from '@nestjs/common';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { PrismaService } from '../prisma/prisma.service';
import type { AscAnalyticsApi, AscInstance } from './asc-analytics-api';
import {
  AscAgreementError,
  AscError,
  AscRateLimitedError,
  AscRejectedKeyError,
  AscSegmentSizeError,
  AscUnreachableError,
} from './asc-errors';
import { AGREEMENT_MISSING } from './asc-http-errors';
import type { AscKeywordFieldSync } from './asc-keyword-field-sync.service';
import type { AscFeaturingSync } from './asc-featuring-sync.service';
import type { AscReviewReplySync } from './asc-review-reply-sync.service';
import type {
  OpenedConnection,
  StoreConnectionService,
} from './store-connection.service';
import type { StoreReportApplier } from './store-report-applier';
import type { StoreReportRequester } from './store-report-requester';
import {
  ADMIN_KEY_NEEDED,
  PARTIAL_SYNC,
  REPORTS_ROLE_NEEDED,
  AscReportSync,
} from './asc-report-sync.service';
import { DiscoveryHeaderError } from './discovery-report';
import { StoreConnectionRejectedError } from './store-sync-summary';

const VISIBLE = new Set(['111']);

const instance = (id: string, processingDate: string): AscInstance => ({
  id,
  granularity: 'DAILY',
  processingDate,
});

function build(status: OpenedConnection['status'] = 'active') {
  const api = {
    discoveryReport: jest.fn((_remoteId: string, variant: string) =>
      Promise.resolve(variant === 'standard' ? { id: 'report' } : null),
    ),
    dailyInstances: jest.fn((reportId: string) =>
      Promise.resolve(
        reportId === 'snapshot-report'
          ? [instance('s1', '2026-09-01'), instance('s2', '2026-09-03')]
          : [instance('o1', '2026-09-02')],
      ),
    ),
  };
  const connection: OpenedConnection = {
    id: 'conn_1',
    status,
    reportAccess: 'admin',
    replyAccess: 'unknown',
    lastError: null,
    api: api as unknown as AscAnalyticsApi,
  };
  const connections = {
    openAppStore: jest.fn().mockResolvedValue(connection),
    markSynced: jest.fn().mockResolvedValue(undefined),
    markRejected: jest.fn().mockResolvedValue(undefined),
  };
  const requester = {
    retire: jest.fn().mockResolvedValue(undefined),
    ensure: jest.fn().mockResolvedValue({
      apps: 1,
      reportAccess: 'admin',
      forbidden: false,
      reportsRefused: false,
      visible: VISIBLE,
      failed: 0,
    }),
  };
  const applier = {
    apply: jest.fn().mockResolvedValue({ rows: 4, unresolved: [] }),
    repivot: jest.fn().mockResolvedValue({ rows: 0, unresolved: [] }),
  };
  const keywordFields = {
    run: jest.fn().mockResolvedValue({ fields: 0, changed: 0 }),
  };
  const featuring = {
    run: jest
      .fn()
      .mockResolvedValue({ nominations: 0, promoText: 0, events: 0 }),
  };
  const reviewReplies = {
    run: jest.fn().mockResolvedValue({ changed: 0, cleared: 0 }),
  };
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    storeReportInstance: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    storeReportRequest: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'req_snapshot',
          appId: 'app_1',
          accessType: 'ONE_TIME_SNAPSHOT',
          remoteId: 'remote-snapshot',
          reportId: 'snapshot-report',
          lastProcessingDate: null,
          detailedReportId: null,
          detailedLastProcessingDate: null,
        },
        {
          id: 'req_ongoing',
          appId: 'app_1',
          accessType: 'ONGOING',
          remoteId: 'remote-ongoing',
          reportId: null,
          lastProcessingDate: new Date('2026-09-01T00:00:00.000Z'),
          detailedReportId: null,
          detailedLastProcessingDate: null,
        },
      ]),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  let currentWorkspace = 'ws_1';
  const workspace = {
    get current() {
      return currentWorkspace;
    },
    require: jest.fn(() => currentWorkspace),
  };
  const setWorkspace = (id: string) => {
    currentWorkspace = id;
  };
  const service = new AscReportSync(
    prisma as unknown as PrismaService,
    connections as unknown as StoreConnectionService,
    requester as unknown as StoreReportRequester,
    applier as unknown as StoreReportApplier,
    keywordFields as unknown as AscKeywordFieldSync,
    featuring as unknown as AscFeaturingSync,
    reviewReplies as unknown as AscReviewReplySync,
    workspace as unknown as WorkspaceContext,
  );
  return {
    service,
    api,
    connections,
    requester,
    applier,
    prisma,
    keywordFields,
    featuring,
    reviewReplies,
    setWorkspace,
  };
}

const appliedIds = (applier: { apply: jest.Mock }) =>
  applier.apply.mock.calls.map(
    ([, item]: [unknown, { instance: AscInstance }]) => item.instance.id,
  );

describe('AscReportSync', () => {
  it('ends without a connection or with a rejected one', async () => {
    const { service, connections, requester } = build();
    connections.openAppStore.mockResolvedValueOnce(null);
    await expect(service.run()).resolves.toBeNull();

    const rejected = build('rejected');
    await expect(rejected.service.run()).resolves.toBeNull();
    expect(requester.ensure).not.toHaveBeenCalled();
  });

  it('applies instances in ascending processing date order across the snapshot and the ongoing request', async () => {
    const { service, applier } = build();

    await service.run();

    expect(appliedIds(applier)).toEqual(['s1', 'o1', 's2']);
  });

  it('finds and remembers the report of a request that has none, and lists instances after the last processing date', async () => {
    const { service, api, prisma } = build();

    await service.run();

    expect(api.discoveryReport).toHaveBeenCalledWith(
      'remote-ongoing',
      'standard',
    );
    expect(prisma.storeReportRequest.update).toHaveBeenCalledWith({
      where: { id: 'req_ongoing' },
      data: { reportId: 'report' },
    });
    expect(api.dailyInstances).toHaveBeenCalledWith('report', '2026-09-01');
    expect(api.dailyInstances).toHaveBeenCalledWith('snapshot-report', null);
  });

  it('waits while no discovery report exists yet', async () => {
    const { service, api, applier } = build();
    api.discoveryReport.mockImplementation(() => Promise.resolve(null));

    await service.run();

    expect(api.dailyInstances).toHaveBeenCalledTimes(1);
    expect(appliedIds(applier)).toEqual(['s1', 's2']);
  });

  it('stops the run after the instance ceiling and leaves the rest for the next run', async () => {
    const { service, applier } = build();
    service.maxInstancesPerRun = 2;

    const summary = await service.run();

    expect(appliedIds(applier)).toEqual(['s1', 'o1']);
    expect(summary?.instances).toBe(2);
  });

  it('skips the rest of a request after a segment arrives with the wrong size', async () => {
    const { service, applier } = build();
    applier.apply.mockRejectedValueOnce(new AscSegmentSizeError(10, 9));

    const summary = await service.run();

    expect(appliedIds(applier)).toEqual(['s1', 'o1']);
    expect(summary?.instances).toBe(1);
  });

  it('keeps applying the other requests when one instance cannot be read, and says so', async () => {
    const { service, applier, connections } = build();
    applier.apply.mockRejectedValueOnce(new DiscoveryHeaderError(['Counts']));

    const summary = await service.run();

    expect(appliedIds(applier)).toEqual(['s1', 'o1']);
    expect(summary).toMatchObject({ instances: 1, failed: 1 });
    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'admin',
      PARTIAL_SYNC,
    );
  });

  it('says so when apple failed one of the apps', async () => {
    const { service, requester, connections } = build();
    requester.ensure.mockResolvedValue({
      apps: 2,
      reportAccess: 'admin',
      forbidden: false,
      reportsRefused: false,
      visible: VISIBLE,
      failed: 1,
    });

    await service.run();

    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'admin',
      PARTIAL_SYNC,
    );
  });

  it('keeps the earlier warning on an attempt that is not the last, so a retry decides', async () => {
    const { service, applier, connections } = build();
    connections.openAppStore.mockResolvedValueOnce({
      ...(await connections.openAppStore()),
      lastError: ADMIN_KEY_NEEDED,
    });
    applier.apply.mockRejectedValueOnce(new AscUnreachableError('timeout'));

    const summary = await service.run(false);

    expect(summary).toMatchObject({ instances: 1, failed: 1 });
    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'admin',
      ADMIN_KEY_NEEDED,
    );
  });

  it('names a key that cannot request reports at once, even on an attempt that is retried', async () => {
    const { service, requester, connections } = build();
    requester.ensure.mockResolvedValue({
      apps: 2,
      reportAccess: 'readOnly',
      forbidden: true,
      reportsRefused: false,
      visible: VISIBLE,
      failed: 1,
    });

    await service.run(false);

    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'readOnly',
      ADMIN_KEY_NEEDED,
    );
  });

  it.each([true, false])(
    'keeps the connection of a key that may not read reports, with the final attempt %s',
    async (finalAttempt) => {
      const { service, requester, connections, prisma, applier, ...reads } =
        build();
      requester.ensure.mockResolvedValue({
        apps: 1,
        reportAccess: 'unknown',
        forbidden: false,
        reportsRefused: true,
        visible: VISIBLE,
        failed: 1,
      });

      await service.run(finalAttempt);

      expect(connections.markRejected).not.toHaveBeenCalled();
      expect(prisma.storeReportRequest.findMany).not.toHaveBeenCalled();
      expect(applier.apply).not.toHaveBeenCalled();
      expect(reads.keywordFields.run).toHaveBeenCalledTimes(1);
      expect(reads.featuring.run).toHaveBeenCalledTimes(1);
      expect(reads.reviewReplies.run).toHaveBeenCalledTimes(1);
      expect(connections.markSynced).toHaveBeenCalledWith(
        'APP_STORE',
        'unknown',
        REPORTS_ROLE_NEEDED,
      );
      expect(REPORTS_ROLE_NEEDED).toBe(
        'This key cannot read reports, so the store funnel stays empty. Connect a key with the Admin role to fill it.',
      );
    },
  );

  it('clears the warning on an attempt that is not the last when nothing failed', async () => {
    const { service, connections } = build();
    connections.openAppStore.mockResolvedValueOnce({
      ...(await connections.openAppStore()),
      lastError: PARTIAL_SYNC,
    });

    await service.run(false);

    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'admin',
      null,
    );
  });

  it('ends the run normally on a rate limit after recording what was applied', async () => {
    const { service, applier, connections } = build();
    applier.apply
      .mockResolvedValueOnce({ rows: 3, unresolved: [] })
      .mockRejectedValueOnce(new AscRateLimitedError('slow', 429, null));

    const summary = await service.run();

    expect(summary).toMatchObject({ instances: 1, rows: 3, rateLimited: true });
    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'admin',
      null,
    );
  });

  it('marks the connection rejected and throws unrecoverable on a rejected key', async () => {
    const { service, requester, connections } = build();
    requester.ensure.mockRejectedValue(
      new AscRejectedKeyError('revoked', 401, 'NOT_AUTHORIZED'),
    );

    await expect(service.run()).rejects.toBeInstanceOf(
      StoreConnectionRejectedError,
    );
    expect(connections.markRejected).toHaveBeenCalledWith(
      'APP_STORE',
      expect.stringContaining('refused this key'),
    );
    expect(connections.markSynced).not.toHaveBeenCalled();
  });

  it('marks the connection rejected with the agreement Apple asks for', async () => {
    const { service, requester, connections } = build();
    requester.ensure.mockRejectedValue(
      new AscAgreementError(
        'agreement',
        403,
        'FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED',
      ),
    );

    await expect(service.run()).rejects.toBeInstanceOf(
      StoreConnectionRejectedError,
    );
    expect(connections.markRejected).toHaveBeenCalledWith(
      'APP_STORE',
      AGREEMENT_MISSING,
    );
  });

  it('marks the connection synced with the access it learned', async () => {
    const { service, requester, connections } = build();
    requester.ensure.mockResolvedValue({
      apps: 1,
      reportAccess: 'readOnly',
      forbidden: true,
      reportsRefused: false,
      visible: VISIBLE,
    });

    await service.run();

    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'readOnly',
      ADMIN_KEY_NEEDED,
    );
  });

  it('reports every unresolved territory once per run', async () => {
    const { service, applier } = build();
    applier.apply.mockResolvedValue({ rows: 1, unresolved: ['Atlantis'] });

    const summary = await service.run();

    expect(summary?.unresolved).toEqual(['Atlantis']);
  });

  it('lets any other failure fail the job for a retry', async () => {
    const { service, applier, connections } = build();
    applier.apply.mockRejectedValue(new Error('database down'));

    await expect(service.run()).rejects.toThrow('database down');
    expect(connections.markSynced).not.toHaveBeenCalled();
  });

  it('asks for the detailed report beside the standard one and applies its instances as page rows', async () => {
    const { service, api, applier, prisma } = build();
    api.discoveryReport.mockImplementation(
      (_remoteId: string, variant: string) =>
        Promise.resolve({
          id: variant === 'detailed' ? 'detailed-report' : 'report',
        }),
    );
    api.dailyInstances.mockImplementation((reportId: string) =>
      Promise.resolve(
        reportId === 'detailed-report' ? [instance('d1', '2026-09-04')] : [],
      ),
    );

    await service.run();

    expect(api.discoveryReport).toHaveBeenCalledWith(
      'remote-ongoing',
      'detailed',
    );
    expect(prisma.storeReportRequest.update).toHaveBeenCalledWith({
      where: { id: 'req_ongoing' },
      data: { detailedReportId: 'detailed-report' },
    });
    const variants = applier.apply.mock.calls.map(
      ([, item]: [unknown, { variant: string }]) => item.variant,
    );
    expect(variants).toEqual(['detailed', 'detailed']);
  });

  it('ignores a detailed report the key may not read', async () => {
    const { service, api, applier, connections } = build();
    api.discoveryReport.mockImplementation(
      (_remoteId: string, variant: string) =>
        variant === 'detailed'
          ? Promise.reject(
              new AscRejectedKeyError('no', 403, 'FORBIDDEN_ERROR'),
            )
          : Promise.resolve({ id: 'report' }),
    );

    await expect(service.run()).resolves.not.toBeNull();

    expect(applier.apply).toHaveBeenCalled();
    expect(connections.markRejected).not.toHaveBeenCalled();
  });

  it('keeps the standard lane when listing the detailed report fails', async () => {
    const { service, api, applier, connections } = build();
    api.discoveryReport.mockImplementation(
      (_remoteId: string, variant: string) =>
        variant === 'detailed'
          ? Promise.reject(new AscError('gone', 500, 'UNEXPECTED_ERROR'))
          : Promise.resolve({ id: 'report' }),
    );

    await expect(service.run()).resolves.not.toBeNull();

    expect(applier.apply).toHaveBeenCalled();
    expect(connections.markRejected).not.toHaveBeenCalled();
  });

  it('keeps syncing the other requests when apple fails one standard listing, and says so', async () => {
    const { service, api, applier, connections } = build();
    api.dailyInstances.mockImplementation((reportId: string) =>
      reportId === 'snapshot-report'
        ? Promise.reject(new AscError('down', 500, 'UNEXPECTED_ERROR'))
        : Promise.resolve([instance('o1', '2026-09-02')]),
    );

    const summary = await service.run();

    expect(appliedIds(applier)).toEqual(['o1']);
    expect(summary).toMatchObject({ instances: 1, failed: 1 });
    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'admin',
      PARTIAL_SYNC,
    );
  });

  it('keeps syncing the other requests when apple cannot be reached for one standard listing', async () => {
    const { service, api, applier } = build();
    api.dailyInstances.mockImplementation((reportId: string) =>
      reportId === 'snapshot-report'
        ? Promise.reject(new AscUnreachableError('timeout'))
        : Promise.resolve([instance('o1', '2026-09-02')]),
    );

    await expect(service.run()).resolves.toMatchObject({ failed: 1 });
    expect(appliedIds(applier)).toEqual(['o1']);
  });

  it('keeps syncing the other requests when finding the report of one request fails', async () => {
    const { service, api, applier } = build();
    api.discoveryReport.mockImplementation(
      (remoteId: string, variant: string) =>
        remoteId === 'remote-ongoing' && variant === 'standard'
          ? Promise.reject(new AscError('down', 503, null))
          : Promise.resolve(null),
    );

    const summary = await service.run();

    expect(appliedIds(applier)).toEqual(['s1', 's2']);
    expect(summary?.failed).toBe(1);
  });

  it('retires a request whose report apple no longer has and keeps syncing the others', async () => {
    const { service, api, applier, requester, connections } = build();
    api.dailyInstances.mockImplementation((reportId: string) =>
      reportId === 'snapshot-report'
        ? Promise.reject(
            new AscError(
              "There is no resource of type 'analyticsReports' with id 'snapshot-report'",
              404,
              'NOT_FOUND',
            ),
          )
        : Promise.resolve([instance('o1', '2026-09-02')]),
    );

    const summary = await service.run();

    expect(requester.retire).toHaveBeenCalledWith('req_snapshot');
    expect(appliedIds(applier)).toEqual(['o1']);
    expect(summary?.failed).toBe(1);
    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'admin',
      PARTIAL_SYNC,
    );
  });

  it('retires a request apple no longer has when finding its report answers 404', async () => {
    const { service, api, requester } = build();
    api.discoveryReport.mockImplementation((remoteId: string) =>
      remoteId === 'remote-ongoing'
        ? Promise.reject(new AscError('gone', 404, 'NOT_FOUND'))
        : Promise.resolve(null),
    );

    await service.run();

    expect(requester.retire).toHaveBeenCalledWith('req_ongoing');
    expect(api.discoveryReport).not.toHaveBeenCalledWith(
      'remote-ongoing',
      'detailed',
    );
  });

  it('keeps a request apple only failed to list', async () => {
    const { service, api, requester } = build();
    api.dailyInstances.mockRejectedValue(new AscError('down', 500, null));

    await service.run();

    expect(requester.retire).not.toHaveBeenCalled();
  });

  it('still rejects the key when apple refuses a standard listing', async () => {
    const { service, api, connections } = build();
    api.dailyInstances.mockRejectedValue(
      new AscRejectedKeyError('no', 403, 'FORBIDDEN_ERROR'),
    );

    await expect(service.run()).rejects.toBeInstanceOf(
      StoreConnectionRejectedError,
    );
    expect(connections.markRejected).toHaveBeenCalled();
  });

  it('still ends the run normally when a standard listing is rate limited', async () => {
    const { service, api, connections } = build();
    api.dailyInstances.mockRejectedValue(
      new AscRateLimitedError('slow', 429, null),
    );

    await expect(service.run()).resolves.toMatchObject({ rateLimited: true });
    expect(connections.markSynced).toHaveBeenCalledWith(
      'APP_STORE',
      'admin',
      null,
    );
  });

  it('sets rateLimited when the keyword field import answers 429', async () => {
    const { service, keywordFields, connections } = build();
    keywordFields.run.mockRejectedValue(
      new AscRateLimitedError('slow', 429, null),
    );

    await expect(service.run()).resolves.toMatchObject({ rateLimited: true });
    expect(connections.markSynced).toHaveBeenCalled();
  });

  it('imports the keyword fields even when the download fails', async () => {
    const { service, applier, keywordFields } = build();
    applier.apply.mockRejectedValue(new Error('down'));

    await expect(service.run()).rejects.toThrow('down');
    expect(keywordFields.run).toHaveBeenCalled();
  });

  it('skips the keyword field import when the download is rate limited', async () => {
    const { service, applier, keywordFields } = build();
    applier.apply.mockRejectedValue(new AscRateLimitedError('slow', 429, null));

    await expect(service.run()).resolves.toMatchObject({ rateLimited: true });
    expect(keywordFields.run).not.toHaveBeenCalled();
  });

  it('skips the keyword field import when the download ends with a rejected key', async () => {
    const { service, applier, keywordFields } = build();
    applier.apply.mockRejectedValue(
      new AscRejectedKeyError('refused', 403, null),
    );

    await expect(service.run()).rejects.toThrow(UnrecoverableError);
    expect(keywordFields.run).not.toHaveBeenCalled();
  });

  it('reports the keyword field counts of the import', async () => {
    const { service, keywordFields } = build();
    keywordFields.run.mockResolvedValue({ fields: 3, changed: 2 });

    await expect(service.run()).resolves.toMatchObject({
      fields: 3,
      fieldsChanged: 2,
    });
  });

  it('marks the connection rejected when the featuring read is refused', async () => {
    const { service, featuring, connections, keywordFields } = build();
    featuring.run.mockRejectedValue(
      new AscRejectedKeyError('refused', 403, null),
    );

    await expect(service.run()).rejects.toThrow(UnrecoverableError);
    expect(keywordFields.run).toHaveBeenCalled();
    expect(connections.markRejected).toHaveBeenCalledWith(
      'APP_STORE',
      expect.stringContaining('refused this key'),
    );
  });

  it('reports the featuring reads beside the keyword field import', async () => {
    const { service, featuring } = build();
    featuring.run.mockResolvedValue({
      nominations: 2,
      promoText: 21,
      events: 1,
    });

    await expect(service.run()).resolves.toMatchObject({
      nominations: 2,
      promoText: 21,
      events: 1,
    });
  });

  it('keeps syncing when the featuring reads fail and waits for the next run', async () => {
    const { service, featuring, connections } = build();
    featuring.run.mockRejectedValue(new Error('the featuring reads exploded'));

    await expect(service.run()).resolves.toBeTruthy();
    expect(connections.markSynced).toHaveBeenCalled();
  });

  it('flags a rate limit of the featuring reads instead of failing the run', async () => {
    const { service, featuring } = build();
    featuring.run.mockRejectedValue(new AscRateLimitedError('slow down', 429));

    await expect(service.run()).resolves.toMatchObject({ rateLimited: true });
  });

  it('stops before the featuring reads when a rate limit already ended the run', async () => {
    const { service, featuring, keywordFields } = build();
    keywordFields.run.mockRejectedValue(
      new AscRateLimitedError('slow down', 429),
    );

    await expect(service.run()).resolves.toMatchObject({ rateLimited: true });
    expect(featuring.run).not.toHaveBeenCalled();
  });

  it('reads the replies after the featuring reads, also when the download failed', async () => {
    const good = build();
    const failed = build();
    failed.applier.apply.mockRejectedValue(new Error('down'));

    await good.service.run();
    await expect(failed.service.run()).rejects.toThrow('down');

    for (const { featuring, reviewReplies } of [good, failed]) {
      expect(reviewReplies.run).toHaveBeenCalledTimes(1);
      expect(featuring.run.mock.invocationCallOrder[0]).toBeLessThan(
        reviewReplies.run.mock.invocationCallOrder[0],
      );
    }
  });

  it('reads the replies of the apps the key can see', async () => {
    const { service, reviewReplies } = build();

    await service.run();

    expect(reviewReplies.run).toHaveBeenCalledWith(VISIBLE);
  });

  it('reports the replies it read', async () => {
    const { service, reviewReplies } = build();
    reviewReplies.run.mockResolvedValue({ changed: 4, cleared: 1 });

    await expect(service.run()).resolves.toMatchObject({
      replies: 4,
      repliesCleared: 1,
    });
  });

  it('does not read replies after a rate limit', async () => {
    const { service, featuring, reviewReplies } = build();
    featuring.run.mockRejectedValue(
      new AscRateLimitedError('slow down', 429, null),
    );

    await expect(service.run()).resolves.toMatchObject({ rateLimited: true });
    expect(reviewReplies.run).not.toHaveBeenCalled();
  });

  it('flags a rate limit of the reply read instead of failing the run', async () => {
    const { service, reviewReplies } = build();
    reviewReplies.run.mockRejectedValue(
      new AscRateLimitedError('slow down', 429, null),
    );

    await expect(service.run()).resolves.toMatchObject({ rateLimited: true });
  });

  it('keeps the run when the reply read fails', async () => {
    const { service, reviewReplies, connections } = build();
    reviewReplies.run.mockRejectedValue(new Error('the replies exploded'));

    await expect(service.run()).resolves.toMatchObject({ replies: 0 });
    expect(connections.markSynced).toHaveBeenCalled();
  });

  it('marks the connection rejected when the reply read finds the key refused', async () => {
    const { service, reviewReplies, connections } = build();
    reviewReplies.run.mockRejectedValue(
      new AscRejectedKeyError('refused', 401, null),
    );

    await expect(service.run()).rejects.toThrow(UnrecoverableError);
    expect(connections.markRejected).toHaveBeenCalled();
  });

  it('never rejects the key over a detailed instance and keeps applying the standard ones', async () => {
    const { service, api, applier, connections } = build();
    api.discoveryReport.mockImplementation(
      (_remoteId: string, variant: string) =>
        Promise.resolve({
          id: variant === 'detailed' ? 'detailed-report' : 'report',
        }),
    );
    api.dailyInstances.mockImplementation((reportId: string) =>
      Promise.resolve(
        reportId === 'detailed-report'
          ? [instance('d1', '2026-09-01')]
          : [instance('o1', '2026-09-02'), instance('o2', '2026-09-03')],
      ),
    );
    applier.apply.mockImplementation(
      (_api: unknown, item: { variant: string }) =>
        item.variant === 'detailed'
          ? Promise.reject(
              new AscRejectedKeyError('no', 403, 'FORBIDDEN_ERROR'),
            )
          : Promise.resolve({ rows: 1, unresolved: [] }),
    );

    await service.run();

    expect(connections.markRejected).not.toHaveBeenCalled();
    expect(
      applier.apply.mock.calls
        .map(
          ([, item]: [unknown, { instance: AscInstance }]) => item.instance.id,
        )
        .filter((id: string) => id.startsWith('o')),
    ).toEqual(['o1', 'o1', 'o2', 'o2']);
  });

  it('repivots every stored day from its stored instances before ensuring requests and logs the day count once', async () => {
    const { service, prisma, applier, requester } = build();
    const standardRaw = Buffer.from('standard-gzip');
    const detailedRaw = Buffer.from('detailed-gzip');
    const otherRaw = Buffer.from('other-gzip');
    prisma.$queryRaw.mockResolvedValue([
      { appId: 'app_1', processingDate: '2026-09-10' },
      { appId: 'app_1', processingDate: '2026-09-11' },
    ]);
    prisma.storeReportInstance.findMany
      .mockResolvedValueOnce([
        { id: 'inst_standard', raw: standardRaw },
        { id: 'inst_detailed', raw: detailedRaw },
      ])
      .mockResolvedValueOnce([{ id: 'inst_other', raw: otherRaw }]);
    applier.repivot
      .mockResolvedValueOnce({ rows: 2, unresolved: [] })
      .mockResolvedValueOnce({ rows: 1, unresolved: [] });
    const info = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await service.run();

    expect(prisma.storeReportInstance.findMany).toHaveBeenNthCalledWith(1, {
      where: {
        appId: 'app_1',
        processingDate: new Date('2026-09-10T00:00:00.000Z'),
        granularity: 'DAILY',
      },
      orderBy: [{ fetchedAt: 'asc' }, { id: 'asc' }],
      select: { id: true, raw: true },
    });
    expect(applier.repivot).toHaveBeenNthCalledWith(1, {
      appId: 'app_1',
      processingDate: '2026-09-10',
      raws: [standardRaw, detailedRaw],
    });
    expect(applier.repivot).toHaveBeenNthCalledWith(2, {
      appId: 'app_1',
      processingDate: '2026-09-11',
      raws: [otherRaw],
    });
    expect(applier.repivot).toHaveBeenCalledTimes(2);
    expect(applier.repivot.mock.invocationCallOrder[1]).toBeLessThan(
      requester.ensure.mock.invocationCallOrder[0],
    );
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][0]).toContain('2');
    info.mockRestore();
  });

  it('loads nothing and skips repivot when there are no candidates', async () => {
    const { service, prisma, applier, requester } = build();
    const info = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await service.run();

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.storeReportInstance.findMany).not.toHaveBeenCalled();
    expect(applier.repivot).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
    expect(requester.ensure).toHaveBeenCalledTimes(1);
    info.mockRestore();
  });

  it('warns and continues to the next day and download when repivot fails for one day', async () => {
    const { service, prisma, applier } = build();
    const failure = new Error('corrupt gzip');
    const badRaw = Buffer.from('bad');
    const goodRaw = Buffer.from('good');
    prisma.$queryRaw.mockResolvedValue([
      { appId: 'app_1', processingDate: '2026-09-10' },
      { appId: 'app_1', processingDate: '2026-09-11' },
    ]);
    prisma.storeReportInstance.findMany
      .mockResolvedValueOnce([{ id: 'inst_bad', raw: badRaw }])
      .mockResolvedValueOnce([{ id: 'inst_good', raw: goodRaw }]);
    applier.repivot
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce({ rows: 3, unresolved: [] });
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const info = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    const summary = await service.run();

    expect(summary).toMatchObject({ instances: 3 });
    expect(applier.repivot).toHaveBeenCalledTimes(2);
    expect(applier.repivot).toHaveBeenNthCalledWith(2, {
      appId: 'app_1',
      processingDate: '2026-09-11',
      raws: [goodRaw],
    });
    expect(applier.apply).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('2026-09-10'),
      failure,
    );
    expect(warn.mock.calls[0][0]).toContain('waits for the next sync');
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][0]).toContain('1');
    warn.mockRestore();
    info.mockRestore();
  });

  it('warns and continues the sync when reading repivot candidates fails', async () => {
    const { service, prisma, applier, requester } = build();
    const failure = new Error('db unavailable');
    prisma.$queryRaw.mockRejectedValue(failure);
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const summary = await service.run();

    expect(summary).toMatchObject({ instances: 3 });
    expect(prisma.storeReportInstance.findMany).not.toHaveBeenCalled();
    expect(applier.repivot).not.toHaveBeenCalled();
    expect(requester.ensure).toHaveBeenCalledTimes(1);
    expect(applier.apply).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.any(String), failure);
    warn.mockRestore();
  });

  it('skips a day without stored instances and tries the instances of the next one in stored order', async () => {
    const { service, prisma, applier } = build();
    const firstRaw = Buffer.from('first');
    const secondRaw = Buffer.from('second');
    prisma.$queryRaw.mockResolvedValue([
      { appId: 'app_1', processingDate: '2026-09-10' },
      { appId: 'app_1', processingDate: '2026-09-11' },
    ]);
    prisma.storeReportInstance.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'inst_a', raw: firstRaw },
        { id: 'inst_b', raw: secondRaw },
      ]);
    applier.repivot
      .mockResolvedValueOnce({ rows: 0, unresolved: [] })
      .mockResolvedValueOnce({ rows: 2, unresolved: [] });
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const info = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await service.run();

    expect(applier.repivot).toHaveBeenCalledTimes(2);
    expect(applier.repivot).toHaveBeenNthCalledWith(1, {
      appId: 'app_1',
      processingDate: '2026-09-10',
      raws: [],
    });
    expect(applier.repivot).toHaveBeenNthCalledWith(2, {
      appId: 'app_1',
      processingDate: '2026-09-11',
      raws: [firstRaw, secondRaw],
    });
    expect(warn).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][0]).toContain('1');
    warn.mockRestore();
    info.mockRestore();
  });

  it('hands every stored instance of a day to one write in the order they were fetched', async () => {
    const { service, prisma, applier } = build();
    const olderRaw = Buffer.from('older');
    const newerRaw = Buffer.from('newer');
    type StoredRow = { id: string; raw: Buffer; fetchedAt: Date };
    const stored: StoredRow[] = [
      {
        id: 'inst_a_newer',
        raw: newerRaw,
        fetchedAt: new Date('2026-09-12T09:00:00.000Z'),
      },
      {
        id: 'inst_z_older',
        raw: olderRaw,
        fetchedAt: new Date('2026-09-12T08:00:00.000Z'),
      },
    ];
    prisma.$queryRaw.mockResolvedValue([
      { appId: 'app_1', processingDate: '2026-09-12' },
    ]);
    prisma.storeReportInstance.findMany.mockImplementationOnce(
      ({ orderBy }: { orderBy?: Array<Record<string, 'asc' | 'desc'>> }) =>
        Promise.resolve(
          [...stored].sort((left, right) => {
            for (const clause of orderBy ?? []) {
              const [[field, direction]] = Object.entries(clause);
              const diff =
                field === 'fetchedAt'
                  ? left.fetchedAt.getTime() - right.fetchedAt.getTime()
                  : field === 'id'
                    ? left.id.localeCompare(right.id)
                    : 0;
              if (diff !== 0) return direction === 'asc' ? diff : -diff;
            }
            return 0;
          }),
        ),
    );
    applier.repivot.mockResolvedValue({ rows: 3, unresolved: [] });
    const info = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    try {
      await service.run();

      expect(prisma.storeReportInstance.findMany).toHaveBeenCalledWith({
        where: {
          appId: 'app_1',
          processingDate: new Date('2026-09-12T00:00:00.000Z'),
          granularity: 'DAILY',
        },
        orderBy: [{ fetchedAt: 'asc' }, { id: 'asc' }],
        select: { id: true, raw: true },
      });
      expect(applier.repivot.mock.calls).toEqual([
        [
          {
            appId: 'app_1',
            processingDate: '2026-09-12',
            raws: [olderRaw, newerRaw],
          },
        ],
      ]);
      expect(info).toHaveBeenCalledTimes(1);
      expect(info).toHaveBeenCalledWith('re-pivoted 1 stored report day');
    } finally {
      info.mockRestore();
    }
  });

  describe('repivot cursor', () => {
    type RawQuery = { sql: string; values: unknown[] };
    const rawQueries = (prisma: { $queryRaw: jest.Mock }): RawQuery[] =>
      prisma.$queryRaw.mock.calls.map(([query]) => query as RawQuery);

    it('asks from the beginning on the first run with one query', async () => {
      const { service, prisma } = build();
      service.repivotDaysPerRun = 2;
      prisma.$queryRaw.mockResolvedValueOnce([
        { appId: 'app_1', processingDate: '2026-09-12' },
      ]);

      await service.run();

      const queries = rawQueries(prisma);
      expect(queries).toHaveLength(1);
      expect(queries[0].sql).not.toContain('p."processingDate" <');
      expect(queries[0].values).toEqual([2]);
    });

    it('moves the cursor after a full page and queries strictly after it on the next run', async () => {
      const { service, prisma, applier } = build();
      service.repivotDaysPerRun = 2;
      prisma.$queryRaw
        .mockResolvedValueOnce([
          { appId: 'app_1', processingDate: '2026-09-12' },
          { appId: 'app_2', processingDate: '2026-09-11' },
        ])
        .mockResolvedValueOnce([]);
      prisma.storeReportInstance.findMany.mockResolvedValue([]);
      applier.repivot.mockResolvedValue({ rows: 0, unresolved: [] });

      await service.run();
      await service.run();

      const queries = rawQueries(prisma);
      expect(queries).toHaveLength(2);
      expect(queries[0].values).toEqual([2]);
      expect(queries[1].sql).toMatch(
        /AND \(p\."processingDate" < \?::date\s+OR \(p\."processingDate" = \?::date AND p\."appId" > \?\)\)/,
      );
      expect(queries[1].values).toEqual([
        new Date('2026-09-11T00:00:00.000Z'),
        new Date('2026-09-11T00:00:00.000Z'),
        'app_2',
        2,
      ]);
    });

    it('resets the cursor after a short page without running a second query in the same run', async () => {
      const { service, prisma } = build();
      service.repivotDaysPerRun = 2;
      prisma.$queryRaw
        .mockResolvedValueOnce([
          { appId: 'app_1', processingDate: '2026-09-12' },
          { appId: 'app_2', processingDate: '2026-09-11' },
        ])
        .mockResolvedValueOnce([
          { appId: 'app_3', processingDate: '2026-09-10' },
        ])
        .mockResolvedValueOnce([]);

      await service.run();
      await service.run();
      await service.run();

      const queries = rawQueries(prisma);
      expect(queries).toHaveLength(3);
      expect(queries[1].values).toEqual([
        new Date('2026-09-11T00:00:00.000Z'),
        new Date('2026-09-11T00:00:00.000Z'),
        'app_2',
        2,
      ]);
      expect(queries[2].sql).not.toContain('p."processingDate" <');
      expect(queries[2].values).toEqual([2]);
    });

    it('makes exactly one repivot query per run regardless of page length', async () => {
      const { service, prisma } = build();
      service.repivotDaysPerRun = 2;
      prisma.$queryRaw
        .mockResolvedValueOnce([
          { appId: 'app_1', processingDate: '2026-09-12' },
          { appId: 'app_2', processingDate: '2026-09-11' },
        ])
        .mockResolvedValueOnce([
          { appId: 'app_3', processingDate: '2026-09-10' },
        ])
        .mockResolvedValueOnce([]);

      await service.run();
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);

      await service.run();
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);

      await service.run();
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
    });

    it('leaves the cursor unchanged when the repivot query throws', async () => {
      const { service, prisma } = build();
      service.repivotDaysPerRun = 1;
      const failure = new Error('db unavailable');
      prisma.$queryRaw
        .mockResolvedValueOnce([
          { appId: 'app_1', processingDate: '2026-09-12' },
        ])
        .mockRejectedValueOnce(failure)
        .mockResolvedValueOnce([]);
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      await service.run();
      const summary = await service.run();
      await service.run();

      expect(summary).toMatchObject({ instances: 3 });
      expect(warn).toHaveBeenCalledWith(expect.any(String), failure);
      const queries = rawQueries(prisma);
      expect(queries).toHaveLength(3);
      expect(queries[1].values).toEqual([
        new Date('2026-09-12T00:00:00.000Z'),
        new Date('2026-09-12T00:00:00.000Z'),
        'app_1',
        1,
      ]);
      expect(queries[2].values).toEqual([
        new Date('2026-09-12T00:00:00.000Z'),
        new Date('2026-09-12T00:00:00.000Z'),
        'app_1',
        1,
      ]);
      warn.mockRestore();
    });

    it('skips the repivot query when repivotDaysPerRun is zero', async () => {
      const { service, prisma, applier, requester } = build();
      service.repivotDaysPerRun = 0;

      const summary = await service.run();

      expect(summary).toMatchObject({ instances: 3 });
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(prisma.storeReportInstance.findMany).not.toHaveBeenCalled();
      expect(applier.repivot).not.toHaveBeenCalled();
      expect(requester.ensure).toHaveBeenCalledTimes(1);
    });

    it('keeps the cursor per workspace when runs alternate', async () => {
      const { service, prisma, setWorkspace } = build();
      service.repivotDaysPerRun = 1;
      prisma.$queryRaw
        .mockResolvedValueOnce([
          { appId: 'app_a', processingDate: '2026-09-12' },
        ])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      setWorkspace('ws_a');
      await service.run();

      setWorkspace('ws_b');
      await service.run();

      setWorkspace('ws_a');
      await service.run();

      const queries = rawQueries(prisma);
      expect(queries).toHaveLength(3);
      expect(queries[0].sql).not.toContain('p."processingDate" <');
      expect(queries[0].values).toEqual([1]);
      expect(queries[1].sql).not.toContain('p."processingDate" <');
      expect(queries[1].values).toEqual([1]);
      expect(queries[2].sql).toMatch(
        /AND \(p\."processingDate" < \?::date\s+OR \(p\."processingDate" = \?::date AND p\."appId" > \?\)\)/,
      );
      expect(queries[2].values).toEqual([
        new Date('2026-09-12T00:00:00.000Z'),
        new Date('2026-09-12T00:00:00.000Z'),
        'app_a',
        1,
      ]);
    });
  });
});
