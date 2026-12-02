import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, Store } from '@prisma/client';
import { ShelfPresence } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CompetitorShelfPresenceService } from './competitor-shelf-presence.service';

const PRIMARY = 'primary-id';

interface ReadStub {
  hostStoreAppId: string;
  date: Date;
  size: number;
  capturedAt: Date;
}

interface RowStub {
  hostStoreAppId: string;
  date: Date;
  position: number;
}

const read = (
  hostStoreAppId: string,
  day: string,
  size: number,
  capturedAt = `${day}T12:00:00.000Z`,
): ReadStub => ({
  hostStoreAppId,
  date: new Date(`${day}T00:00:00.000Z`),
  size,
  capturedAt: new Date(capturedAt),
});

const row = (
  hostStoreAppId: string,
  day: string,
  position: number,
): RowStub => ({
  hostStoreAppId,
  date: new Date(`${day}T00:00:00.000Z`),
  position,
});

const ROWS: RowStub[] = [
  row('222', '2026-10-01', 1),
  row('222', '2026-11-20', 2),
  row('333', '2026-10-05', 3),
  row('666', '2026-11-20', 1),
  row('808', '2026-11-20', 1),
  row('909', '2026-11-20', 1),
];

const competitor = (
  id: string,
  storeAppId: string,
  name: string,
  snapshots: { capturedAt: Date }[] = [],
) => ({
  id,
  storeAppId,
  name,
  iconUrl: null,
  snapshots,
});

const homeCapture = (capturedAt: string): { capturedAt: Date } => ({
  capturedAt: new Date(capturedAt),
});

const build = (
  app: Record<string, unknown> | null,
  competitors: ReturnType<typeof competitor>[],
  reads: ReadStub[] = [],
  rows: RowStub[] = ROWS,
) => {
  const tx = {
    app: { findMany: jest.fn().mockResolvedValue(competitors) },
    shelfEntry: { findMany: jest.fn().mockResolvedValue(rows) },
    shelfRead: { findMany: jest.fn().mockResolvedValue(reads) },
  };
  const prisma = {
    app: {
      findFirst: jest.fn().mockResolvedValue(app),
      findMany: jest.fn().mockResolvedValue(competitors),
    },
    shelfEntry: {
      findMany: jest.fn().mockResolvedValue(rows),
    },
    shelfRead: {
      findMany: jest.fn().mockResolvedValue(reads),
    },
    withTransaction: jest.fn(
      <T>(run: (client: typeof tx) => Promise<T>): Promise<T> => run(tx),
    ),
  };
  const service = new CompetitorShelfPresenceService(
    prisma as unknown as PrismaService,
  );
  return { prisma, tx, service };
};

interface ShelfStore {
  competitors: ReturnType<typeof competitor>[];
  rows: RowStub[];
  reads: ReadStub[];
  afterRows: (() => void) | null;
  beforeTransaction: (() => void) | null;
}

interface StoreTx {
  app: { findMany: () => Promise<ReturnType<typeof competitor>[]> };
  shelfEntry: { findMany: () => Promise<RowStub[]> };
  shelfRead: { findMany: () => Promise<ReadStub[]> };
}

const buildStore = (
  app: Record<string, unknown> | null,
  competitors: ReturnType<typeof competitor>[],
  reads: ReadStub[],
  rows: RowStub[],
) => {
  const store: ShelfStore = {
    competitors,
    rows,
    reads,
    afterRows: null,
    beforeTransaction: null,
  };

  const answerRows = (source: RowStub[]): Promise<RowStub[]> => {
    const copied = structuredClone(source);
    store.afterRows?.();
    return Promise.resolve(copied);
  };

  const prisma = {
    app: {
      findFirst: jest.fn().mockResolvedValue(app),
      findMany: jest.fn(() =>
        Promise.resolve(structuredClone(store.competitors)),
      ),
    },
    shelfEntry: { findMany: jest.fn(() => answerRows(store.rows)) },
    shelfRead: {
      findMany: jest.fn(() => Promise.resolve(structuredClone(store.reads))),
    },
    withTransaction: jest.fn(
      <T>(run: (tx: StoreTx) => Promise<T>): Promise<T> => {
        store.beforeTransaction?.();
        const snapshot = structuredClone({
          competitors: store.competitors,
          rows: store.rows,
          reads: store.reads,
        });
        const tx: StoreTx = {
          app: {
            findMany: () =>
              Promise.resolve(structuredClone(snapshot.competitors)),
          },
          shelfEntry: { findMany: () => answerRows(snapshot.rows) },
          shelfRead: {
            findMany: () => Promise.resolve(structuredClone(snapshot.reads)),
          },
        };
        return run(tx);
      },
    ),
  };

  const service = new CompetitorShelfPresenceService(
    prisma as unknown as PrismaService,
  );
  return { prisma, service, store };
};

const appStoreApp = {
  id: PRIMARY,
  store: Store.APP_STORE,
  storeAppId: '1111111111',
  country: 'us',
};

describe('CompetitorShelfPresenceService', () => {
  it('orders pages on shelf first by position, then the rest by name, and counts them', async () => {
    const { service } = build(
      appStoreApp,
      [
        competitor('pos-two', '222', 'Alpha'),
        competitor('pos-one', '666', 'Aardvark'),
        competitor('tie-b', '909', 'Alpha'),
        competitor('tie-a', '808', 'Alpha'),
        competitor('unread', '444', 'Beta'),
        competitor('dropped', '555', 'Ahead'),
        competitor('empty', '333', 'zeta'),
      ],
      [
        read('222', '2026-11-20', 5),
        read('666', '2026-11-20', 7),
        read('909', '2026-11-20', 4),
        read('808', '2026-11-20', 4),
        read('555', '2026-11-20', 3),
        read('333', '2026-11-19', 0),
      ],
    );

    const presence: ShelfPresence = await service.shelfPresence(PRIMARY);

    expect(presence.pages.map((page) => page.appId)).toEqual([
      'pos-one',
      'tie-a',
      'tie-b',
      'pos-two',
      'dropped',
      'unread',
      'empty',
    ]);
    expect(presence.pagesRead).toBe(6);
    expect(presence.onPages).toBe(4);
    expect(presence.asOf).toBe('2026-11-20');
    expect(presence.country).toBe('us');
    expect(presence.appId).toBe(PRIMARY);
    expect(presence.pages[0]).toMatchObject({
      appId: 'pos-one',
      storeAppId: '666',
      name: 'Aardvark',
      capturedOn: '2026-11-20',
      shelfSize: 7,
      position: 1,
    });
    expect(presence.pages[3]).toMatchObject({
      appId: 'pos-two',
      capturedOn: '2026-11-20',
      shelfSize: 5,
      position: 2,
      firstSeenOn: '2026-10-01',
      lastSeenOn: '2026-11-20',
    });
    expect(presence.pages[4]).toMatchObject({
      appId: 'dropped',
      name: 'Ahead',
      capturedOn: '2026-11-20',
      shelfSize: 3,
      position: null,
      firstSeenOn: null,
      lastSeenOn: null,
    });
  });

  it('never reads a position from item rows of a page whose shelf no read row covers', async () => {
    const { service } = build(appStoreApp, [
      competitor('page-x', '222', 'Unread'),
    ]);

    const presence = await service.shelfPresence(PRIMARY);

    expect(presence.pagesRead).toBe(0);
    expect(presence.onPages).toBe(0);
    expect(presence.asOf).toBeNull();
    expect(presence.pages[0]).toMatchObject({
      capturedOn: null,
      shelfSize: null,
      position: null,
    });
  });

  it('counts an empty shelf as read with no position and keeps the earlier sightings', async () => {
    const { service } = build(
      appStoreApp,
      [competitor('page-y', '333', 'Empty')],
      [read('333', '2026-11-19', 0)],
    );

    const presence = await service.shelfPresence(PRIMARY);

    expect(presence.pagesRead).toBe(1);
    expect(presence.onPages).toBe(0);
    expect(presence.pages[0]).toMatchObject({
      capturedOn: '2026-11-19',
      shelfSize: 0,
      position: null,
      firstSeenOn: '2026-10-05',
      lastSeenOn: '2026-10-05',
    });
  });

  it('takes the size and the place from the same observation of the newest read day', async () => {
    const { service } = build(
      appStoreApp,
      [competitor('page-r', '222', 'Replaced')],
      [read('222', '2026-11-19', 2), read('222', '2026-11-20', 10)],
      [
        row('222', '2026-11-19', 1),
        row('222', '2026-11-20', 1),
        row('222', '2026-11-20', 10),
      ],
    );

    const presence = await service.shelfPresence(PRIMARY);

    expect(presence.pages[0]).toMatchObject({
      capturedOn: '2026-11-20',
      shelfSize: 10,
      position: 10,
      firstSeenOn: '2026-11-19',
      lastSeenOn: '2026-11-20',
    });
    expect(presence.pagesRead).toBe(1);
    expect(presence.onPages).toBe(1);
  });

  it('answers a read day without a row for the app as read and not listed', async () => {
    const { service } = build(
      appStoreApp,
      [competitor('page-d', '222', 'Dropped')],
      [read('222', '2026-11-20', 4)],
      [row('222', '2026-11-19', 2)],
    );

    const presence = await service.shelfPresence(PRIMARY);

    expect(presence.pagesRead).toBe(1);
    expect(presence.onPages).toBe(0);
    expect(presence.pages[0]).toMatchObject({
      capturedOn: '2026-11-20',
      shelfSize: 4,
      position: null,
      firstSeenOn: '2026-11-19',
      lastSeenOn: '2026-11-19',
    });
  });

  it('reads the rows and the reads in one RepeatableRead transaction on the transaction client', async () => {
    const { prisma, tx, service } = build(appStoreApp, [
      competitor('page-1', '222', 'Alpha'),
    ]);

    await service.shelfPresence(PRIMARY);

    expect(prisma.withTransaction).toHaveBeenCalledTimes(1);
    const [, options] = prisma.withTransaction.mock.calls[0] as unknown as [
      unknown,
      { isolationLevel: Prisma.TransactionIsolationLevel },
    ];
    expect(options?.isolationLevel).toBe(
      Prisma.TransactionIsolationLevel.RepeatableRead,
    );
    expect(tx.shelfEntry.findMany).toHaveBeenCalledTimes(1);
    expect(tx.shelfRead.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.shelfEntry.findMany).not.toHaveBeenCalled();
    expect(prisma.shelfRead.findMany).not.toHaveBeenCalled();
  });

  it('counts a place and a size of the same capture when a same-day recapture commits between the shelf queries', async () => {
    const day = '2026-11-20';
    const { service, store } = buildStore(
      appStoreApp,
      [
        competitor('page-1', '222', 'Alpha', [
          homeCapture('2026-11-20T12:00:00.000Z'),
        ]),
      ],
      [read('222', day, 10)],
      [row('222', day, 10)],
    );
    store.afterRows = () => {
      const replaced = store.reads[0];
      replaced.size = 2;
      replaced.capturedAt = new Date('2026-11-20T12:01:00.000Z');
      store.rows = [row('222', day, 2)];
    };

    const presence = await service.shelfPresence(PRIMARY);

    expect(presence.pages[0]).toMatchObject({
      capturedOn: day,
      position: 10,
      shelfSize: 10,
    });
  });

  it('leaves a page unread when a home capture that stores no read commits before the transaction', async () => {
    const day = '2026-11-20';
    const { service, store } = buildStore(
      appStoreApp,
      [
        competitor('page-1', '222', 'Alpha', [
          homeCapture('2026-11-20T12:00:00.000Z'),
        ]),
      ],
      [read('222', day, 10)],
      [row('222', day, 1)],
    );
    store.beforeTransaction = () => {
      store.competitors[0].snapshots.unshift(
        homeCapture('2026-11-20T12:01:00.000Z'),
      );
    };

    const presence = await service.shelfPresence(PRIMARY);

    expect(presence.pagesRead).toBe(0);
    expect(presence.onPages).toBe(0);
    expect(presence.pages[0]).toMatchObject({
      capturedOn: null,
      shelfSize: null,
      position: null,
      firstSeenOn: day,
      lastSeenOn: day,
    });
  });

  it('asks for the competitors with their newest home listing, the rows of the app market and the reads of the app market', async () => {
    const { tx, service } = build(appStoreApp, [
      competitor('page-1', '222', 'Alpha'),
    ]);

    await service.shelfPresence(PRIMARY);

    const [args] = tx.app.findMany.mock.calls[0] as [{ where: unknown }];
    expect(args.where).toMatchObject({
      primaryAppId: PRIMARY,
      store: Store.APP_STORE,
      delistedAt: null,
    });
    const [competitors] = tx.app.findMany.mock.calls[0] as [
      { select: { snapshots: { where: unknown; take: unknown } } },
    ];
    expect(competitors.select).toMatchObject({
      id: true,
      storeAppId: true,
      name: true,
      iconUrl: true,
    });
    expect(competitors.select.snapshots.where).toEqual({
      country: null,
      localization: null,
    });
    expect(competitors.select.snapshots.take).toBe(1);
    const [shelfArgs] = tx.shelfEntry.findMany.mock.calls[0] as [
      { where: unknown; select: unknown; orderBy: unknown },
    ];
    expect(shelfArgs.where).toEqual({
      store: Store.APP_STORE,
      country: 'us',
      listedStoreAppId: '1111111111',
      hostStoreAppId: { in: ['222'] },
    });
    expect(shelfArgs.select).toEqual({
      hostStoreAppId: true,
      date: true,
      position: true,
    });
    const [readArgs] = tx.shelfRead.findMany.mock.calls[0] as [
      { where: unknown; select: unknown },
    ];
    expect(readArgs.where).toEqual({
      store: Store.APP_STORE,
      country: 'us',
      hostStoreAppId: { in: ['222'] },
    });
    expect(readArgs.select).toEqual({
      hostStoreAppId: true,
      date: true,
      size: true,
      capturedAt: true,
    });
  });

  it('answers unread when the newest home capture stored no read, though an older read exists', async () => {
    const { service } = build(
      appStoreApp,
      [
        competitor('page-o', '222', 'Stale', [
          homeCapture('2026-11-20T12:00:00.000Z'),
        ]),
      ],
      [read('222', '2026-11-18', 6)],
      [row('222', '2026-11-18', 2)],
    );

    const presence = await service.shelfPresence(PRIMARY);

    expect(presence.pagesRead).toBe(0);
    expect(presence.onPages).toBe(0);
    expect(presence.pages[0]).toMatchObject({
      capturedOn: null,
      shelfSize: null,
      position: null,
      firstSeenOn: '2026-11-18',
      lastSeenOn: '2026-11-18',
    });
  });

  it('counts a read captured at the instant of the newest home capture', async () => {
    const { service } = build(
      appStoreApp,
      [
        competitor('page-e', '222', 'Same instant', [
          homeCapture('2026-11-20T12:00:00.000Z'),
        ]),
      ],
      [
        read('222', '2026-11-18', 3, '2026-11-18T12:00:00.000Z'),
        read('222', '2026-11-20', 4, '2026-11-20T12:00:00.000Z'),
      ],
      [row('222', '2026-11-20', 1)],
    );

    const presence = await service.shelfPresence(PRIMARY);

    expect(presence.pagesRead).toBe(1);
    expect(presence.onPages).toBe(1);
    expect(presence.pages[0]).toMatchObject({
      capturedOn: '2026-11-20',
      shelfSize: 4,
      position: 1,
    });
  });

  it('counts a read captured later the same day than the newest home capture', async () => {
    const { service } = build(
      appStoreApp,
      [
        competitor('page-l', '222', 'Later read', [
          homeCapture('2026-11-20T08:00:00.000Z'),
        ]),
      ],
      [read('222', '2026-11-20', 5, '2026-11-20T12:00:00.000Z')],
      [row('222', '2026-11-20', 2)],
    );

    const presence = await service.shelfPresence(PRIMARY);

    expect(presence.pagesRead).toBe(1);
    expect(presence.onPages).toBe(1);
    expect(presence.pages[0]).toMatchObject({
      capturedOn: '2026-11-20',
      shelfSize: 5,
      position: 2,
    });
  });

  it('answers an empty page list without asking the shelf tables', async () => {
    const { prisma, tx, service } = build(appStoreApp, []);

    const presence = await service.shelfPresence(PRIMARY);

    expect(prisma.withTransaction).toHaveBeenCalledTimes(1);
    expect(tx.shelfEntry.findMany).not.toHaveBeenCalled();
    expect(tx.shelfRead.findMany).not.toHaveBeenCalled();
    expect(presence).toEqual({
      appId: PRIMARY,
      country: 'us',
      asOf: null,
      pagesRead: 0,
      onPages: 0,
      pages: [],
    });
  });

  it('answers 404 for an unknown app', async () => {
    const { service } = build(null, []);

    await expect(service.shelfPresence('missing')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('answers 400 for a Google Play app', async () => {
    const { prisma, service } = build(
      {
        id: 'play-id',
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example',
        country: 'us',
      },
      [],
    );

    await expect(service.shelfPresence('play-id')).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.app.findMany).not.toHaveBeenCalled();
  });
});
