import type { PrismaService } from '../prisma/prisma.service';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { StoreConnectionService } from './store-connection.service';
import { AscListingApi } from './asc-listing-api';
import { AscRateLimitedError, AscUnreachableError } from './asc-errors';
import {
  AscFeaturingSync,
  EVENTS_ROLE_NEEDED,
  PROMO_TEXT_ROLE_NEEDED,
} from './asc-featuring-sync.service';
import { AscRejectedKeyError } from './asc-errors';
import { FIELD_SYNC_UNSERVED_APP } from './asc-keyword-field-sync.service';
import { failure, ok, recordedRequester } from './asc-transport.fixture';
import type { AscResponse } from './asc-transport';

const APP = { id: 'app_1', storeAppId: '1476097583', country: 'us' };
const WORKSPACE_ID = 'ws_1';

const NOMINATION_PATH = (states: string) =>
  `/v1/nominations?filter[state]=${states}&filter[relatedApps]=${APP.storeAppId}&fields[nominations]=state,submittedDate,publishStartDate,publishEndDate&limit=200`;

const EVENTS_PATH = (storeAppId: string) =>
  `/v1/apps/${storeAppId}/appEvents?fields[appEvents]=eventState,territorySchedules,archivedTerritorySchedules&limit=200`;

const versions = (): AscResponse =>
  ok({
    data: [
      {
        id: 'v1',
        type: 'appStoreVersions',
        attributes: {
          appStoreState: 'READY_FOR_SALE',
          versionString: '5.24.2',
          createdDate: '2026-01-15T10:00:00.000Z',
        },
      },
    ],
    links: {},
  });

const localizations = (promotionalText: string[]): AscResponse =>
  ok({
    data: promotionalText.map((text, index) => ({
      id: `loc-${index}`,
      type: 'appStoreVersionLocalizations',
      attributes: { locale: `l-${index}`, keywords: '', promotionalText: text },
    })),
    links: {},
  });

const nominations = (entries: Record<string, string>[]): AscResponse[] =>
  ['DRAFT', 'SUBMITTED'].map((state) =>
    ok({
      data: entries
        .map((attributes, index) => ({
          id: `nom-${index}`,
          type: 'nominations',
          attributes,
        }))
        .filter(({ attributes }) => attributes.state === state),
      links: {},
    }),
  );

interface EventEntry {
  state: string;
  schedules?: Record<string, unknown>[];
  archived?: Record<string, unknown>[];
}

const events = (entries: EventEntry[]): AscResponse =>
  ok({
    data: entries.map((entry, index) => ({
      id: `event-${index}`,
      type: 'appEvents',
      attributes: {
        eventState: entry.state,
        territorySchedules: entry.schedules ?? [],
        archivedTerritorySchedules: entry.archived ?? [],
      },
    })),
    links: {},
  });

const DAY_MS = 86_400_000;

const daysFromNow = (days: number): string =>
  new Date(Date.now() + days * DAY_MS).toISOString();

const scheduled = (
  startDays: number,
  endDays: number,
  territories: string[] = ['USA'],
) => ({
  territories,
  eventStart: daysFromNow(startDays),
  eventEnd: daysFromNow(endDays),
});

interface RecordOptions {
  connected?: boolean;
  apps?: { id: string; storeAppId: string; country?: string }[];
  responses?: (AscResponse | Error)[];
  storedRow?: boolean;
  connectionAlive?: boolean;
  writeFails?: boolean;
}

interface RecordedWrite {
  where?: Record<string, unknown>;
  data?: Record<string, unknown>;
}

function build(options: RecordOptions = {}) {
  const apps = (options.apps ?? [APP]).map((app) => ({
    country: 'us',
    ...app,
  }));
  const connected = options.connected ?? true;
  const storedRow = options.storedRow ?? true;
  const connectionAlive = options.connectionAlive ?? true;
  const { requester, requests } = recordedRequester(
    ...(options.responses ?? []),
  );
  const connections = {
    openAppStoreListing: jest.fn().mockResolvedValue(
      connected
        ? {
            id: 'conn_1',
            status: 'active',
            api: new AscListingApi(requester),
          }
        : null,
    ),
  };
  const create = jest.fn().mockResolvedValue({});
  const storedConnection = jest
    .fn()
    .mockResolvedValue(connectionAlive ? [{ id: 'conn_1' }] : []);
  const transaction = {
    $queryRaw: storedConnection,
    featuringSync: { create },
  };
  const updateMany = options.writeFails
    ? jest.fn().mockRejectedValue(new Error('the write exploded'))
    : jest.fn().mockResolvedValue({ count: storedRow ? 1 : 0 });
  const prisma = {
    app: { findMany: jest.fn().mockResolvedValue(apps) },
    featuringSync: {
      create,
      updateMany,
    },
    withTransaction: (run: (tx: typeof transaction) => Promise<unknown>) =>
      run(transaction),
  };
  const workspace = { require: jest.fn(() => WORKSPACE_ID) };
  const service = new AscFeaturingSync(
    prisma as unknown as PrismaService,
    connections as unknown as StoreConnectionService,
    workspace as unknown as WorkspaceContext,
  );
  return {
    service,
    requests,
    create,
    storedConnection,
    updateMany: prisma.featuringSync.updateMany,
    findMany: prisma.app.findMany,
  };
}

const writesOf = (mock: { mock: { calls: unknown[][] } }): RecordedWrite[] =>
  mock.mock.calls.map(([call]) => call as RecordedWrite);

const createCallsOf = (mock: { mock: { calls: unknown[][] } }): unknown[] =>
  mock.mock.calls.map(([call]) => call);

describe('AscFeaturingSync.run', () => {
  it('does nothing without a connection', async () => {
    const { service, requests, updateMany } = build({ connected: false });

    await expect(service.run()).resolves.toEqual({
      nominations: 0,
      promoText: 0,
      events: 0,
    });
    expect(requests).toHaveLength(0);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('reads only the primary app store apps of the workspace', async () => {
    const { service, findMany } = build();

    await service.run();

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { store: 'APP_STORE', isCompetitor: false },
        orderBy: { createdAt: 'asc' },
      }),
    );
  });

  it('stores the nomination summary and the promotional text counts of one app', async () => {
    const { service, requests, updateMany } = build({
      responses: [
        versions(),
        localizations(['two weeks of focus', '']),
        ...nominations([
          {
            state: 'SUBMITTED',
            submittedDate: '2026-10-01T09:30:00.000Z',
            publishStartDate: '2026-11-15T00:00:00.000Z',
            publishEndDate: '2026-12-15T00:00:00.000Z',
          },
        ]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 2,
      events: 1,
    });
    expect(requests.map(({ path }) => path)).toEqual([
      expect.stringContaining('/v1/apps/1476097583/appStoreVersions'),
      expect.stringContaining('/appStoreVersionLocalizations'),
      NOMINATION_PATH('DRAFT'),
      NOMINATION_PATH('SUBMITTED'),
      EVENTS_PATH(APP.storeAppId),
    ]);
    expect(requests[2].method).toBe('GET');
    expect(writesOf(updateMany)[0]).toMatchObject({
      where: { appId: APP.id },
      data: {
        draftNominations: 0,
        submittedNominations: 1,
        submittedDate: new Date('2026-10-01T09:30:00.000Z'),
        publishStartDate: new Date('2026-11-15T00:00:00.000Z'),
        publishEndDate: new Date('2026-12-15T00:00:00.000Z'),
        promoFilled: 1,
        promoTotal: 2,
        roleRefused: false,
        nominationsError: null,
        promoError: null,
      },
    });
    expect(writesOf(updateMany)[0].data).toHaveProperty('readAt');
  });

  it('creates the first row while the connection still exists', async () => {
    const { service, create, storedConnection } = build({
      storedRow: false,
      responses: [
        versions(),
        localizations(['two weeks of focus', '']),
        ...nominations([]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 2,
      events: 1,
    });
    expect(storedConnection).toHaveBeenCalled();
    expect(storedConnection.mock.calls[0]).toContain('conn_1');
    expect(createCallsOf(create)[0]).toMatchObject({
      data: {
        workspaceId: WORKSPACE_ID,
        appId: APP.id,
        draftNominations: 0,
        submittedNominations: 0,
        promoFilled: 1,
        promoTotal: 2,
        roleRefused: false,
        nominationsError: null,
        promoError: null,
      },
    });
  });

  it('creates no row after the connection went away', async () => {
    const { service, create, storedConnection } = build({
      storedRow: false,
      connectionAlive: false,
      responses: [
        versions(),
        localizations(['two weeks of focus', '']),
        ...nominations([]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 2,
      events: 1,
    });
    expect(storedConnection).toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('stores the latest publish start among the submissions that can still run', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        localizations(['text']),
        ...nominations([
          { state: 'SUBMITTED' },
          {
            state: 'SUBMITTED',
            submittedDate: '2026-10-01T09:30:00.000Z',
            publishStartDate: '2026-11-15T00:00:00.000Z',
            publishEndDate: '2026-12-15T00:00:00.000Z',
          },
        ]),
        events([]),
      ],
    });

    await service.run();

    expect(writesOf(updateMany)[0].data).toMatchObject({
      submittedDate: new Date('2026-10-01T09:30:00.000Z'),
      publishStartDate: new Date('2026-11-15T00:00:00.000Z'),
      publishEndDate: null,
    });
  });

  it('stores the latest end among the submissions that can still run', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        localizations(['text']),
        ...nominations([
          {
            state: 'SUBMITTED',
            submittedDate: '2026-11-10T09:30:00.000Z',
            publishStartDate: '2026-11-15T00:00:00.000Z',
            publishEndDate: '2999-01-01T00:00:00.000Z',
          },
          {
            state: 'SUBMITTED',
            submittedDate: '2026-10-10T09:30:00.000Z',
            publishStartDate: '2026-11-10T00:00:00.000Z',
            publishEndDate: '2999-02-01T00:00:00.000Z',
          },
        ]),
        events([]),
      ],
    });

    await service.run();

    expect(writesOf(updateMany)[0].data).toMatchObject({
      submittedDate: new Date('2026-11-10T09:30:00.000Z'),
      publishStartDate: new Date('2026-11-15T00:00:00.000Z'),
      publishEndDate: new Date('2999-02-01T00:00:00.000Z'),
    });
  });

  it('stores the window that can still run when the newer nomination has ended', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        localizations(['text']),
        ...nominations([
          {
            state: 'SUBMITTED',
            submittedDate: '2026-11-10T09:30:00.000Z',
            publishStartDate: '2026-11-01T00:00:00.000Z',
            publishEndDate: '2026-11-05T00:00:00.000Z',
          },
          {
            state: 'SUBMITTED',
            submittedDate: '2026-10-10T09:30:00.000Z',
            publishStartDate: '2026-11-15T00:00:00.000Z',
            publishEndDate: '2999-01-01T00:00:00.000Z',
          },
        ]),
        events([]),
      ],
    });

    await service.run();

    expect(writesOf(updateMany)[0].data).toMatchObject({
      submittedNominations: 2,
      submittedDate: new Date('2026-10-10T09:30:00.000Z'),
      publishStartDate: new Date('2026-11-15T00:00:00.000Z'),
      publishEndDate: new Date('2999-01-01T00:00:00.000Z'),
    });
  });

  it('stores the same window whatever order Apple lists the nominations in', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        localizations(['text']),
        ...nominations([
          {
            state: 'SUBMITTED',
            submittedDate: '2026-10-10T09:30:00.000Z',
            publishStartDate: '2026-11-15T00:00:00.000Z',
            publishEndDate: '2999-01-01T00:00:00.000Z',
          },
          {
            state: 'SUBMITTED',
            submittedDate: '2026-11-10T09:30:00.000Z',
            publishStartDate: '2026-11-01T00:00:00.000Z',
            publishEndDate: '2026-11-05T00:00:00.000Z',
          },
        ]),
        events([]),
      ],
    });

    await service.run();

    expect(writesOf(updateMany)[0].data).toMatchObject({
      submittedDate: new Date('2026-10-10T09:30:00.000Z'),
      publishStartDate: new Date('2026-11-15T00:00:00.000Z'),
      publishEndDate: new Date('2999-01-01T00:00:00.000Z'),
    });
  });

  it('counts the nominations of each state and takes the dates of the stored window', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        localizations(['text', 'text', '', '']),
        ...nominations([
          { state: 'DRAFT' },
          { state: 'DRAFT' },
          {
            state: 'SUBMITTED',
            submittedDate: '2026-10-01T09:30:00.000Z',
            publishStartDate: '2026-11-15T00:00:00.000Z',
            publishEndDate: '2026-12-15T00:00:00.000Z',
          },
          {
            state: 'SUBMITTED',
            submittedDate: '2026-09-01T09:30:00.000Z',
            publishStartDate: '2026-10-15T00:00:00.000Z',
            publishEndDate: '2026-11-15T00:00:00.000Z',
          },
        ]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 4,
      events: 1,
    });
    expect(writesOf(updateMany)[0].data).toMatchObject({
      draftNominations: 2,
      submittedNominations: 2,
      submittedDate: new Date('2026-10-01T09:30:00.000Z'),
      publishStartDate: new Date('2026-11-15T00:00:00.000Z'),
      publishEndDate: new Date('2026-12-15T00:00:00.000Z'),
      promoFilled: 2,
      promoTotal: 4,
    });
  });

  it('answers zero counts for an app with no nominations', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        localizations(['']),
        ...nominations([]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 1,
      events: 1,
    });
    expect(writesOf(updateMany)[0].data).toMatchObject({
      draftNominations: 0,
      submittedNominations: 0,
      submittedDate: null,
      promoFilled: 0,
      promoTotal: 1,
      nominationsError: null,
      promoError: null,
    });
  });

  it('counts a whitespace-only promotional text as not filled', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        localizations(['real text', '   ', '']),
        ...nominations([]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 3,
      events: 1,
    });
    expect(writesOf(updateMany)[0].data).toMatchObject({
      promoFilled: 1,
      promoTotal: 3,
    });
  });

  it('stores a role refusal instead of throwing and keeps the promotional text', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        localizations(['set']),
        failure(403, 'NOT_AUTHORIZED'),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 0,
      promoText: 1,
      events: 1,
    });
    expect(writesOf(updateMany)[0].data).toMatchObject({
      roleRefused: true,
      nominationsError: 'NOT_AUTHORIZED detail',
      promoFilled: 1,
      promoTotal: 1,
      promoError: null,
    });
  });

  it('stores the role sentence on the promotional text when apple refuses the localizations', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        failure(403, 'FORBIDDEN_ERROR'),
        ...nominations([]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 0,
      events: 1,
    });
    expect(writesOf(updateMany)[0].data).toMatchObject({
      promoError: PROMO_TEXT_ROLE_NEEDED,
      nominationsError: null,
      roleRefused: false,
      submittedNominations: 0,
    });
  });

  it('stores both refusals of a sales key without throwing', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        failure(403, 'FORBIDDEN_ERROR'),
        failure(403, 'FORBIDDEN_ERROR'),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 0,
      promoText: 0,
      events: 1,
    });
    expect(writesOf(updateMany)[0].data).toMatchObject({
      promoError: PROMO_TEXT_ROLE_NEEDED,
      nominationsError: 'FORBIDDEN_ERROR detail',
      roleRefused: true,
    });
  });

  it('reads the nominations when apple refuses the version read', async () => {
    const { service, requests, updateMany } = build({
      responses: [
        failure(403, 'FORBIDDEN_ERROR'),
        ...nominations([{ state: 'SUBMITTED' }]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 0,
      events: 1,
    });
    expect(requests.map(({ path }) => path)).toEqual([
      expect.stringContaining('/appStoreVersions?'),
      NOMINATION_PATH('DRAFT'),
      NOMINATION_PATH('SUBMITTED'),
      EVENTS_PATH(APP.storeAppId),
    ]);
    expect(writesOf(updateMany)[0].data).toMatchObject({
      submittedNominations: 1,
      promoError: PROMO_TEXT_ROLE_NEEDED,
      nominationsError: null,
      roleRefused: false,
    });
  });

  it('keeps reading the next app after a refused read', async () => {
    const second = { id: 'app_2', storeAppId: '2345678901' };
    const { service, updateMany } = build({
      apps: [APP, second],
      responses: [
        versions(),
        failure(403, 'FORBIDDEN_ERROR'),
        ...nominations([]),
        events([]),
        versions(),
        localizations(['set', '']),
        ...nominations([]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 2,
      promoText: 2,
      events: 2,
    });
    const [first, next] = writesOf(updateMany);
    expect(first).toMatchObject({
      where: { appId: APP.id },
      data: { promoError: PROMO_TEXT_ROLE_NEEDED },
    });
    expect(next).toMatchObject({
      where: { appId: second.id },
      data: { promoError: null, promoFilled: 1, promoTotal: 2 },
    });
  });

  it('rethrows a refused key instead of a per app skip', async () => {
    const { service, updateMany, create } = build({
      responses: [failure(401, 'INVALID_AUTH')],
    });

    await expect(service.run()).rejects.toBeInstanceOf(AscRejectedKeyError);
    expect(updateMany).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('rethrows a rate limit of the version read without storing', async () => {
    const { service, updateMany, create } = build({
      responses: [failure(429, 'RATE_LIMIT_EXCEEDED')],
    });

    await expect(service.run()).rejects.toThrow(AscRateLimitedError);
    expect(updateMany).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('stores the promotional text before rethrowing a rate limit of the nominations', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        localizations(['set']),
        failure(429, 'RATE_LIMIT_EXCEEDED'),
      ],
    });

    await expect(service.run()).rejects.toThrow(AscRateLimitedError);
    expect(writesOf(updateMany)[0].data).toMatchObject({
      promoFilled: 1,
      promoTotal: 1,
      promoError: null,
      nominationsError: 'RATE_LIMIT_EXCEEDED detail',
    });
  });

  it('rethrows the rate limit when the skipped read cannot be stored', async () => {
    const second = { id: 'app_2', storeAppId: '2345678901' };
    const { service, requests, updateMany } = build({
      apps: [APP, second],
      writeFails: true,
      responses: [
        versions(),
        localizations(['set']),
        failure(429, 'RATE_LIMIT_EXCEEDED'),
      ],
    });

    const running = service.run();
    await expect(running).rejects.toBeInstanceOf(AscRateLimitedError);
    await expect(running).rejects.toThrow('RATE_LIMIT_EXCEEDED detail');
    expect(updateMany).toHaveBeenCalled();
    expect(requests).toHaveLength(3);
  });

  it('persists nothing when the promotional text read hits a rate limit', async () => {
    const { service, updateMany, create } = build({
      responses: [versions(), failure(429, 'RATE_LIMIT_EXCEEDED')],
    });

    await expect(service.run()).rejects.toThrow(AscRateLimitedError);
    expect(updateMany).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('records the skip on the stored row of an app that turned invisible', async () => {
    const { service, requests, updateMany, create } = build({
      responses: [failure(404, 'NOT_FOUND')],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 0,
      promoText: 0,
      events: 0,
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].path).toContain('/appStoreVersions');
    expect(create).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalledWith({
      where: { appId: APP.id },
      data: {
        roleRefused: false,
        nominationsError: FIELD_SYNC_UNSERVED_APP,
        promoError: FIELD_SYNC_UNSERVED_APP,
        eventsError: FIELD_SYNC_UNSERVED_APP,
      },
    });
  });

  it('creates no row for an app the key never saw', async () => {
    const { service, updateMany, create } = build({
      storedRow: false,
      responses: [failure(404, 'NOT_FOUND')],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 0,
      promoText: 0,
      events: 0,
    });
    expect(updateMany).toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('reads the nominations of an app with no released version and records the skip', async () => {
    const { service, updateMany } = build({
      responses: [
        ok({ data: [], links: {} }),
        ...nominations([{ state: 'DRAFT' }]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 0,
      events: 1,
    });
    expect(writesOf(updateMany)[0].data).toMatchObject({
      draftNominations: 1,
      promoError:
        'App Store Connect has no released iOS version for this app yet',
      nominationsError: null,
    });
  });

  it('records a failed version read on both rows and keeps going with the next', async () => {
    const second = { id: 'app_2', storeAppId: '2345678901' };
    const unreadable =
      'App Store Connect answered with something AsoBeast could not read';
    const { service, updateMany, create } = build({
      apps: [APP, second],
      responses: [
        ok(null),
        versions(),
        localizations(['set']),
        ...nominations([]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 1,
      events: 1,
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { appId: APP.id },
      data: {
        roleRefused: false,
        nominationsError: unreadable,
        promoError: unreadable,
        eventsError: unreadable,
      },
    });
    expect(create).not.toHaveBeenCalled();
    expect(writesOf(updateMany)[1].data).toMatchObject({
      draftNominations: 0,
      submittedNominations: 0,
      promoFilled: 1,
      promoTotal: 1,
      promoError: null,
    });
  });

  it('reads nothing else of an app whose visibility stayed unknown', async () => {
    const { service, requests, updateMany, create } = build({
      responses: [
        failure(500, 'INTERNAL_ERROR'),
        failure(500, 'INTERNAL_ERROR'),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 0,
      promoText: 0,
      events: 0,
    });
    expect(requests.map(({ path }) => path)).toEqual([
      expect.stringContaining('/appStoreVersions'),
      expect.stringContaining('/appStoreVersions'),
    ]);
    expect(create).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalledWith({
      where: { appId: APP.id },
      data: {
        roleRefused: false,
        nominationsError: 'INTERNAL_ERROR detail',
        promoError: 'INTERNAL_ERROR detail',
        eventsError: 'INTERNAL_ERROR detail',
      },
    });
  });

  it('leaves the promotional text of an app whose localizations fail and reads its nominations', async () => {
    const { service, updateMany } = build({
      responses: [
        versions(),
        failure(500, 'INTERNAL_ERROR'),
        failure(500, 'INTERNAL_ERROR'),
        ...nominations([]),
        events([]),
      ],
    });

    await expect(service.run()).resolves.toEqual({
      nominations: 1,
      promoText: 0,
      events: 1,
    });
    expect(writesOf(updateMany)[0].data).toMatchObject({
      submittedNominations: 0,
      promoError: 'INTERNAL_ERROR detail',
      nominationsError: null,
    });
  });

  describe('the in-app events read', () => {
    const readsBeforeEvents = (): AscResponse[] => [
      versions(),
      localizations(['set']),
      ...nominations([{ state: 'DRAFT' }]),
    ];

    const eventColumnsOf = (data: Record<string, unknown> = {}) =>
      Object.keys(data).filter(
        (key) => key.startsWith('events') || key === 'lastEventEnd',
      );

    it('stores the next event, the last end and the counts with the read', async () => {
      const running = scheduled(-3, 5);
      const ended = scheduled(-40, -20);
      const { service, requests, updateMany } = build({
        responses: [
          ...readsBeforeEvents(),
          events([
            { state: 'PUBLISHED', schedules: [running] },
            { state: 'PAST', archived: [ended] },
            { state: 'IN_REVIEW', schedules: [scheduled(10, 20)] },
            { state: 'DRAFT', schedules: [scheduled(30, 40)] },
          ]),
        ],
      });

      await service.run();

      expect(requests.at(-1)?.path).toBe(EVENTS_PATH(APP.storeAppId));
      const { data } = writesOf(updateMany)[0];
      expect(data).toMatchObject({
        eventsNextStart: new Date(running.eventStart),
        eventsNextEnd: new Date(running.eventEnd),
        lastEventEnd: new Date(ended.eventEnd),
        eventsInReview: 1,
        eventsDraft: 1,
        eventsError: null,
      });
      expect(data?.eventsReadAt).toBeInstanceOf(Date);
      expect(data?.eventsReadAt).toEqual(data?.readAt);
    });

    it("judges the calendar in the app's home storefront", async () => {
      const { service, updateMany } = build({
        apps: [{ ...APP, country: 'gb' }],
        responses: [
          ...readsBeforeEvents(),
          events([{ state: 'APPROVED', schedules: [scheduled(2, 9)] }]),
        ],
      });

      await service.run();

      expect(writesOf(updateMany)[0].data).toMatchObject({
        eventsNextStart: null,
        eventsNextEnd: null,
      });
    });

    it('clears an earlier next event when none is scheduled', async () => {
      const { service, updateMany } = build({
        responses: [...readsBeforeEvents(), events([])],
      });

      await service.run();

      expect(writesOf(updateMany)[0].data).toMatchObject({
        eventsNextStart: null,
        eventsNextEnd: null,
        lastEventEnd: null,
      });
    });

    it('records the missing role when apple refuses the events read', async () => {
      const { service, updateMany } = build({
        responses: [...readsBeforeEvents(), failure(403, 'NOT_AUTHORIZED')],
      });

      await expect(service.run()).resolves.toEqual({
        nominations: 1,
        promoText: 1,
        events: 0,
      });
      const { data } = writesOf(updateMany)[0];
      expect(data).toMatchObject({
        eventsError: EVENTS_ROLE_NEEDED,
        promoFilled: 1,
        draftNominations: 1,
        nominationsError: null,
      });
      expect(eventColumnsOf(data)).toEqual(['eventsError']);
    });

    it('records an app the key cannot see on the events read', async () => {
      const { service, updateMany } = build({
        responses: [...readsBeforeEvents(), failure(404, 'NOT_FOUND')],
      });

      await service.run();

      expect(writesOf(updateMany)[0].data).toMatchObject({
        eventsError: FIELD_SYNC_UNSERVED_APP,
      });
    });

    it('reads the events when the key may not read the version', async () => {
      const running = scheduled(-1, 6);
      const { service, updateMany } = build({
        responses: [
          failure(403, 'FORBIDDEN_ERROR'),
          ...nominations([]),
          events([{ state: 'PUBLISHED', schedules: [running] }]),
        ],
      });

      await expect(service.run()).resolves.toEqual({
        nominations: 1,
        promoText: 0,
        events: 1,
      });
      expect(writesOf(updateMany)[0].data).toMatchObject({
        promoError: PROMO_TEXT_ROLE_NEEDED,
        eventsNextStart: new Date(running.eventStart),
        eventsNextEnd: new Date(running.eventEnd),
        eventsError: null,
      });
    });

    it('keeps the promotional text and nominations when the events read is rate limited', async () => {
      const { service, updateMany } = build({
        responses: [
          ...readsBeforeEvents(),
          failure(429, 'RATE_LIMIT_EXCEEDED'),
        ],
      });

      await expect(service.run()).rejects.toBeInstanceOf(AscRateLimitedError);
      const { data } = writesOf(updateMany)[0];
      expect(data).toMatchObject({
        promoFilled: 1,
        promoTotal: 1,
        draftNominations: 1,
        nominationsError: null,
        promoError: null,
        eventsError: 'RATE_LIMIT_EXCEEDED detail',
      });
      expect(eventColumnsOf(data)).toEqual(['eventsError']);
    });

    it('keeps the earlier reads when the events read cannot reach apple', async () => {
      const second = { id: 'app_2', storeAppId: '2345678901' };
      const { service, updateMany } = build({
        apps: [APP, second],
        responses: [
          ...readsBeforeEvents(),
          new AscUnreachableError('socket hang up'),
          ...readsBeforeEvents(),
          events([]),
        ],
      });

      await expect(service.run()).resolves.toEqual({
        nominations: 1,
        promoText: 1,
        events: 1,
      });
      const [first, next] = writesOf(updateMany);
      expect(first).toMatchObject({
        where: { appId: APP.id },
        data: {
          promoFilled: 1,
          draftNominations: 1,
          eventsError: 'App Store Connect did not answer: socket hang up',
        },
      });
      expect(eventColumnsOf(first.data)).toEqual(['eventsError']);
      expect(next).toMatchObject({
        where: { appId: second.id },
        data: { eventsError: null },
      });
    });

    it('writes no event column when the nominations read is rate limited', async () => {
      const { service, requests, updateMany } = build({
        responses: [
          versions(),
          localizations(['set']),
          failure(429, 'RATE_LIMIT_EXCEEDED'),
        ],
      });

      await expect(service.run()).rejects.toBeInstanceOf(AscRateLimitedError);
      expect(eventColumnsOf(writesOf(updateMany)[0].data)).toEqual([]);
      expect(requests.some(({ path }) => path.includes('/appEvents'))).toBe(
        false,
      );
    });

    it('records the unread events of an app the key cannot see', async () => {
      const { service, requests, updateMany } = build({
        responses: [failure(404, 'NOT_FOUND')],
      });

      await service.run();

      expect(writesOf(updateMany)[0].data).toMatchObject({
        eventsError: FIELD_SYNC_UNSERVED_APP,
      });
      expect(requests.some(({ path }) => path.includes('/appEvents'))).toBe(
        false,
      );
    });

    it('counts the apps whose events were read', async () => {
      const second = { id: 'app_2', storeAppId: '2345678901' };
      const { service } = build({
        apps: [APP, second],
        responses: [
          ...readsBeforeEvents(),
          events([]),
          ...readsBeforeEvents(),
          failure(403, 'NOT_AUTHORIZED'),
        ],
      });

      await expect(service.run()).resolves.toMatchObject({
        nominations: 2,
        events: 1,
      });
    });
  });
});
