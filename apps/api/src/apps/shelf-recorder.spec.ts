import { Store, Prisma } from '@prisma/client';
import { NormalizedShelf } from '../store-providers/types';
import { ShelfRecorder } from './shelf-recorder';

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
};

const build = () => {
  const tx: Tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    shelfEntry: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 3 }),
    },
  };
  const recorder = new ShelfRecorder();
  return {
    recorder,
    tx,
    record: (shelf: NormalizedShelf | undefined, page = PAGE) =>
      recorder.record(
        tx as unknown as Prisma.TransactionClient,
        page,
        CAPTURED_AT,
        shelf,
      ),
  };
};

describe('ShelfRecorder', () => {
  it('writes the shelf rows in order with one based positions', async () => {
    const { record, tx } = build();

    await expect(record(SHELF)).resolves.toBe(3);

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
      shelf: 'similarItems',
      listedStoreAppId: '284882215',
      title: 'Spotify',
      developer: 'Spotify AB',
      capturedAt: CAPTURED_AT,
    });
    expect(rows.data[1]).toEqual({
      store: Store.APP_STORE,
      hostStoreAppId: '1094591345',
      country: 'us',
      date: new Date('2026-11-06T00:00:00.000Z'),
      position: 2,
      shelf: 'similarItems',
      listedStoreAppId: '324684580',
      title: 'Podcasts',
      capturedAt: CAPTURED_AT,
    });
  });

  it('replaces the rows of the same host, country and day', async () => {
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
      tx.shelfEntry.createMany.mock.invocationCallOrder[0],
    );
  });

  it('writes nothing and answers zero for an empty shelf', async () => {
    const { record, tx } = build();

    await expect(record({ shelf: 'similarItems', items: [] })).resolves.toBe(0);

    expect(tx.shelfEntry.createMany).not.toHaveBeenCalled();
    expect(tx.shelfEntry.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('answers null and touches nothing for an unread shelf', async () => {
    const { record, tx } = build();

    await expect(record(undefined)).resolves.toBeNull();

    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.shelfEntry.deleteMany).not.toHaveBeenCalled();
    expect(tx.shelfEntry.createMany).not.toHaveBeenCalled();
  });

  it('answers null and touches nothing for a google play page', async () => {
    const { record, tx } = build();

    await expect(
      record(SHELF, { ...PAGE, store: Store.GOOGLE_PLAY }),
    ).resolves.toBeNull();

    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.shelfEntry.deleteMany).not.toHaveBeenCalled();
    expect(tx.shelfEntry.createMany).not.toHaveBeenCalled();
  });
});
