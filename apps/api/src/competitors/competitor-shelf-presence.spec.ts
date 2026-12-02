import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import { ShelfPresence } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CompetitorShelfPresenceService } from './competitor-shelf-presence.service';

const PRIMARY = 'primary-id';

interface SnapshotStub {
  capturedAt: Date;
  shelfItemCount: number | null;
  country?: string | null;
  localization?: string | null;
}

const snapshot = (
  capturedAt: string,
  shelfItemCount: number | null,
): SnapshotStub => ({ capturedAt: new Date(capturedAt), shelfItemCount });

const competitor = (
  id: string,
  storeAppId: string,
  name: string,
  snapshots: SnapshotStub[] = [],
) => ({ id, storeAppId, name, iconUrl: null, snapshots });

const build = (
  app: Record<string, unknown> | null,
  competitors: ReturnType<typeof competitor>[],
) => {
  const prisma = {
    app: {
      findFirst: jest.fn().mockResolvedValue(app),
      findMany: jest.fn().mockResolvedValue(competitors),
    },
    shelfEntry: {
      findMany: jest.fn().mockResolvedValue([
        {
          hostStoreAppId: '222',
          date: new Date('2026-10-01T00:00:00.000Z'),
          position: 1,
        },
        {
          hostStoreAppId: '222',
          date: new Date('2026-11-20T00:00:00.000Z'),
          position: 2,
        },
        {
          hostStoreAppId: '333',
          date: new Date('2026-10-05T00:00:00.000Z'),
          position: 3,
        },
        {
          hostStoreAppId: '666',
          date: new Date('2026-11-20T00:00:00.000Z'),
          position: 1,
        },
        {
          hostStoreAppId: '808',
          date: new Date('2026-11-20T00:00:00.000Z'),
          position: 1,
        },
        {
          hostStoreAppId: '909',
          date: new Date('2026-11-20T00:00:00.000Z'),
          position: 1,
        },
      ]),
    },
  };
  const service = new CompetitorShelfPresenceService(
    prisma as unknown as PrismaService,
  );
  return { prisma, service };
};

const appStoreApp = {
  id: PRIMARY,
  store: Store.APP_STORE,
  storeAppId: '1111111111',
  country: 'us',
};

describe('CompetitorShelfPresenceService', () => {
  it('orders pages on shelf first by position, then the rest by name, and counts them', async () => {
    const { service } = build(appStoreApp, [
      competitor('pos-two', '222', 'Alpha', [
        snapshot('2026-11-20T12:00:00Z', 5),
      ]),
      competitor('pos-one', '666', 'Aardvark', [
        snapshot('2026-11-20T08:00:00Z', 7),
      ]),
      competitor('tie-b', '909', 'Alpha', [
        snapshot('2026-11-20T07:00:00Z', 4),
      ]),
      competitor('tie-a', '808', 'Alpha', [
        snapshot('2026-11-20T06:00:00Z', 4),
      ]),
      competitor('unread', '444', 'Beta', [
        snapshot('2026-11-18T09:00:00Z', null),
      ]),
      competitor('dropped', '555', 'Ahead', [
        snapshot('2026-11-20T10:00:00Z', 3),
      ]),
      competitor('empty', '333', 'zeta', [snapshot('2026-11-19T09:00:00Z', 0)]),
    ]);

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

  it('counts a page whose shelf was never read in neither pagesRead nor onPages', async () => {
    const { service } = build(appStoreApp, [
      competitor('page-x', '222', 'Unread', [
        snapshot('2026-11-20T12:00:00Z', null),
      ]),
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
    const { service } = build(appStoreApp, [
      competitor('page-y', '333', 'Empty', [
        snapshot('2026-11-19T09:00:00Z', 0),
      ]),
    ]);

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

  it('reads only the latest home listing and never a newer market snapshot', async () => {
    const { prisma, service } = build(appStoreApp, [
      competitor('page-z', '222', 'Marketed', [
        snapshot('2026-11-20T09:00:00Z', 4),
        {
          capturedAt: new Date('2026-11-21T09:00:00Z'),
          shelfItemCount: 1,
          country: 'gb',
        },
      ]),
    ]);

    const presence = await service.shelfPresence(PRIMARY);

    const [competitors] = prisma.app.findMany.mock.calls[0] as [
      { select: { snapshots: { where: unknown } } },
    ];
    expect(competitors.select.snapshots.where).toEqual({
      country: null,
      localization: null,
    });
    expect(presence.pages[0].capturedOn).toBe('2026-11-20');
    expect(presence.pages[0].position).toBe(2);
  });

  it('asks only for App Store competitors that are not delisted and rows in the app market', async () => {
    const { prisma, service } = build(appStoreApp, [
      competitor('page-1', '222', 'Alpha'),
    ]);

    await service.shelfPresence(PRIMARY);

    const [args] = prisma.app.findMany.mock.calls[0] as [{ where: unknown }];
    expect(args.where).toMatchObject({
      primaryAppId: PRIMARY,
      store: Store.APP_STORE,
      delistedAt: null,
    });
    const [shelfArgs] = prisma.shelfEntry.findMany.mock.calls[0] as [
      { where: unknown },
    ];
    expect(shelfArgs.where).toEqual({
      store: Store.APP_STORE,
      country: 'us',
      listedStoreAppId: '1111111111',
      hostStoreAppId: { in: ['222'] },
    });
  });

  it('answers an empty page list without asking the shelf table', async () => {
    const { prisma, service } = build(appStoreApp, []);

    const presence = await service.shelfPresence(PRIMARY);

    expect(prisma.shelfEntry.findMany).not.toHaveBeenCalled();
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
