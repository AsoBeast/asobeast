import { Store, Prisma } from '@prisma/client';
import { NormalizedShelf } from '../store-providers/types';
import { ShelfPage, ShelfRecorder } from './shelf-recorder';

const CAPTURED_AT = new Date('2026-11-06T10:20:30.000Z');

const PAGE = {
  store: Store.APP_STORE,
  storeAppId: '1094591345',
  country: 'us',
};

const SHELF: NormalizedShelf = {
  shelf: 'similarItems',
  items: [
    { storeAppId: '284882215', title: 'Spotify', developer: 'Spotify AB' },
    { storeAppId: '324684580', title: 'Podcasts' },
    {
      storeAppId: '9780203305826',
      title: 'Broken',
      iconUrl: 'https://cdn.test/icon.png',
    },
  ],
};

type Tx = {
  $executeRaw: jest.Mock;
  shelfEntry: { deleteMany: jest.Mock; createMany: jest.Mock };
  shelfRead: { upsert: jest.Mock; findUnique: jest.Mock };
};

const build = () => {
  const tx: Tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    shelfEntry: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 3 }),
    },
    shelfRead: {
      upsert: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue(null),
    },
  };
  const recorder = new ShelfRecorder();
  return {
    recorder,
    tx,
    record: (
      shelf: NormalizedShelf | undefined,
      page: ShelfPage = PAGE,
      capturedAt: Date = CAPTURED_AT,
    ) =>
      recorder.record(
        tx as unknown as Prisma.TransactionClient,
        page,
        capturedAt,
        shelf,
      ),
  };
};

describe('ShelfRecorder', () => {
  it('writes the read row and the shelf rows in order with one based positions', async () => {
    const { record, tx } = build();

    await expect(record(SHELF)).resolves.toBe(3);

    expect(tx.shelfRead.upsert).toHaveBeenCalledWith({
      where: {
        store_hostStoreAppId_country_date: {
          store: Store.APP_STORE,
          hostStoreAppId: '1094591345',
          country: 'us',
          date: new Date('2026-11-06T00:00:00.000Z'),
        },
      },
      create: {
        store: Store.APP_STORE,
        hostStoreAppId: '1094591345',
        country: 'us',
        date: new Date('2026-11-06T00:00:00.000Z'),
        size: 3,
        capturedAt: CAPTURED_AT,
      },
      update: { size: 3, capturedAt: CAPTURED_AT },
    });
    const [rows] = tx.shelfEntry.createMany.mock.calls[0] as [
      { data: Record<string, unknown>[] },
    ];
    expect(rows.data).toHaveLength(3);
    expect(rows.data.map((row) => row.position)).toEqual([1, 2, 3]);
    expect(rows.data[0]).toEqual({
      store: Store.APP_STORE,
      hostStoreAppId: '1094591345',
      country: 'us',
      date: new Date('2026-11-06T00:00:00.000Z'),
      position: 1,
      listedStoreAppId: '284882215',
    });
    expect(rows.data[1]).toEqual({
      store: Store.APP_STORE,
      hostStoreAppId: '1094591345',
      country: 'us',
      date: new Date('2026-11-06T00:00:00.000Z'),
      position: 2,
      listedStoreAppId: '324684580',
    });
  });

  it('replaces the rows and the read of the same host, country and day', async () => {
    const { record, tx } = build();

    await record(SHELF);

    expect(tx.shelfEntry.deleteMany).toHaveBeenCalledWith({
      where: {
        store: Store.APP_STORE,
        hostStoreAppId: '1094591345',
        country: 'us',
        date: new Date('2026-11-06T00:00:00.000Z'),
      },
    });
    const [upsert] = tx.shelfRead.upsert.mock.calls[0] as [
      { update: Record<string, unknown> },
    ];
    expect(upsert.update).toEqual({ size: 3, capturedAt: CAPTURED_AT });
  });

  it('rereads the stored read under the lock before it writes', async () => {
    const { record, tx } = build();

    await record(SHELF);

    expect(tx.shelfRead.findUnique).toHaveBeenCalledWith({
      where: {
        store_hostStoreAppId_country_date: {
          store: Store.APP_STORE,
          hostStoreAppId: '1094591345',
          country: 'us',
          date: new Date('2026-11-06T00:00:00.000Z'),
        },
      },
    });
    const [statement] = tx.$executeRaw.mock.calls[0] as [TemplateStringsArray];
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.shelfRead.findUnique.mock.invocationCallOrder[0],
    );
    expect(tx.shelfRead.findUnique.mock.invocationCallOrder[0]).toBeLessThan(
      tx.shelfEntry.deleteMany.mock.invocationCallOrder[0],
    );
    expect(statement.join('?')).toContain('pg_advisory_xact_lock');
  });

  it('keeps the read a newer capture stored when an older capture follows', async () => {
    const newer = new Date('2026-11-06T16:00:00.000Z');
    const older = new Date('2026-11-06T08:00:00.000Z');
    const { record, tx } = build();
    let stored: { size: number; capturedAt: Date } | null = null;
    tx.shelfRead.findUnique.mockImplementation(() =>
      Promise.resolve(
        stored === null
          ? null
          : {
              store: Store.APP_STORE,
              hostStoreAppId: '1094591345',
              country: 'us',
              date: new Date('2026-11-06T00:00:00.000Z'),
              ...stored,
            },
      ),
    );
    tx.shelfRead.upsert.mockImplementation(
      ({ create }: { create: { size: number; capturedAt: Date } }) => {
        stored = { size: create.size, capturedAt: create.capturedAt };
        return Promise.resolve({});
      },
    );

    await record(SHELF, PAGE, newer);
    await expect(record(SHELF, PAGE, older)).resolves.toBeNull();

    expect(stored).toEqual({ size: 3, capturedAt: newer });
    expect(tx.shelfEntry.deleteMany).toHaveBeenCalledTimes(1);
    expect(tx.shelfEntry.createMany).toHaveBeenCalledTimes(1);
  });

  it('takes the page level advisory lock before it deletes', async () => {
    const { record, tx } = build();

    await record(SHELF);

    const [statement, lockClass, key] = tx.$executeRaw.mock.calls[0] as [
      TemplateStringsArray,
      number,
      string,
    ];
    expect(statement.join('?')).toContain('pg_advisory_xact_lock');
    expect(lockClass).toBe(8_530_941);
    expect(key).toBe('APP_STORE~1094591345~us~2026-11-06');
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.shelfEntry.deleteMany.mock.invocationCallOrder[0],
    );
    expect(tx.shelfEntry.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.shelfRead.upsert.mock.invocationCallOrder[0],
    );
    expect(tx.shelfRead.upsert.mock.invocationCallOrder[0]).toBeLessThan(
      tx.shelfEntry.createMany.mock.invocationCallOrder[0],
    );
  });

  it('writes a read of size zero and no rows for an empty shelf', async () => {
    const { record, tx } = build();

    await expect(record({ shelf: 'similarItems', items: [] })).resolves.toBe(0);

    const [emptyUpsert] = tx.shelfRead.upsert.mock.calls[0] as [
      { create: Record<string, unknown> },
    ];
    expect(emptyUpsert.create).toMatchObject({
      size: 0,
      capturedAt: CAPTURED_AT,
    });
    expect(tx.shelfEntry.createMany).not.toHaveBeenCalled();
    expect(tx.shelfEntry.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('answers null and touches nothing for an unread shelf', async () => {
    const { record, tx } = build();

    await expect(record(undefined)).resolves.toBeNull();

    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.shelfEntry.deleteMany).not.toHaveBeenCalled();
    expect(tx.shelfRead.upsert).not.toHaveBeenCalled();
    expect(tx.shelfEntry.createMany).not.toHaveBeenCalled();
  });

  it('answers null and touches nothing for a google play page', async () => {
    const { record, tx } = build();

    await expect(
      record(SHELF, { ...PAGE, store: Store.GOOGLE_PLAY }),
    ).resolves.toBeNull();

    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.shelfEntry.deleteMany).not.toHaveBeenCalled();
    expect(tx.shelfRead.upsert).not.toHaveBeenCalled();
    expect(tx.shelfEntry.createMany).not.toHaveBeenCalled();
  });
});
