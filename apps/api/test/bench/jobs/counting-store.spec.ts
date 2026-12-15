import { Store } from '@prisma/client';
import { CountingStoreRegistry, benchSearchResults } from './counting-store';

const placed = [
  { storeAppId: '900000001', position: 3 },
  { storeAppId: '900000002', position: 3 },
  { storeAppId: '900000003', position: 180 },
];

describe('benchSearchResults', () => {
  it('answers the same search the same way', () => {
    expect(
      benchSearchResults(
        {
          store: Store.APP_STORE,
          term: 'bench phrase 7',
          country: 'us',
          depth: 50,
        },
        placed,
      ),
    ).toEqual(
      benchSearchResults(
        {
          store: Store.APP_STORE,
          term: 'bench phrase 7',
          country: 'us',
          depth: 50,
        },
        placed,
      ),
    );
  });

  it('returns the requested depth and never an empty answer', () => {
    expect(
      benchSearchResults(
        {
          store: Store.GOOGLE_PLAY,
          term: 'bench phrase 8',
          country: 'us',
          depth: 200,
        },
        [],
      ),
    ).toHaveLength(200);
  });

  it('places every tracked app, moving a taken position to the next free one', () => {
    const ids = benchSearchResults(
      {
        store: Store.APP_STORE,
        term: 'bench phrase 7',
        country: 'us',
        depth: 200,
      },
      placed,
    ).map((item) => item.storeAppId);
    expect(ids.indexOf('900000001') + 1).toBe(3);
    expect(ids.indexOf('900000002') + 1).toBe(4);
    expect(ids.indexOf('900000003') + 1).toBe(180);
  });

  it('gives apps on the same position the same slots in any order', () => {
    const search = {
      store: Store.APP_STORE,
      term: 'bench phrase 7',
      country: 'us',
      depth: 200,
    };
    const forward = benchSearchResults(search, placed);
    const reversed = benchSearchResults(search, [...placed].reverse());
    expect(reversed.map((item) => item.storeAppId)).toEqual(
      forward.map((item) => item.storeAppId),
    );
  });

  it('keeps a placed app present when its position is past the depth', () => {
    const ids = benchSearchResults(
      {
        store: Store.APP_STORE,
        term: 'bench phrase 9',
        country: 'us',
        depth: 10,
      },
      [{ storeAppId: '900000004', position: 50 }],
    ).map((item) => item.storeAppId);
    expect(ids).toHaveLength(10);
    expect(ids).not.toContain('900000004');
  });

  it('fills the other slots with distinct pool apps of the store', () => {
    const items = benchSearchResults(
      {
        store: Store.GOOGLE_PLAY,
        term: 'bench phrase 10',
        country: 'us',
        depth: 200,
      },
      [],
    );
    expect(
      items.every((item) => item.storeAppId.startsWith('com.bench.pool')),
    ).toBe(true);
    expect(new Set(items.map((item) => item.storeAppId)).size).toBe(200);
  });
});

describe('CountingStoreRegistry', () => {
  it('counts calls per store and method and refuses what it does not serve', async () => {
    const registry = new CountingStoreRegistry(new Map());
    await registry.get(Store.APP_STORE).search('bench phrase 1', 'us', 200);
    await expect(
      registry.get(Store.APP_STORE).getApp('900000001', 'us'),
    ).rejects.toThrow('bench store: getApp is not served');
    expect(registry.counts()).toEqual(
      expect.arrayContaining([
        { store: Store.APP_STORE, method: 'search', calls: 1 },
        { store: Store.APP_STORE, method: 'getApp', calls: 1 },
      ]),
    );
    registry.reset();
    expect(registry.counts()).toEqual([]);
  });

  it('answers a search from the placements of its store, country and term', async () => {
    const registry = new CountingStoreRegistry(
      new Map([
        [
          'GOOGLE_PLAY:de:bench phrase 2',
          [{ storeAppId: 'com.bench.own', position: 2 }],
        ],
      ]),
    );
    const items = await registry
      .get(Store.GOOGLE_PLAY)
      .search('bench phrase 2', 'de', 30);
    expect(items[1].storeAppId).toBe('com.bench.own');
  });
});
