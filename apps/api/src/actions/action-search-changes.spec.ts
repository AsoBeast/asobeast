import { Store } from '@prisma/client';
import type { SearchSourceEpochRow } from '../store-index/search-source-epochs';
import { loadRevisionChanges, revisionChanges } from './action-search-changes';

const day = (n: number): Date => new Date(Date.UTC(2026, 11, n));

const epoch = (
  store: Store,
  source: string,
  n: number,
): SearchSourceEpochRow => ({ store, source, firstSeenAt: day(n) });

describe('revisionChanges', () => {
  it('counts only a change of revision, never the first epoch or an egress change', () => {
    const changes = revisionChanges([
      epoch('APP_STORE', 'app_store:1:direct', 1),
      epoch('APP_STORE', 'app_store:1:proxy', 3),
      epoch('APP_STORE', 'app_store:2:proxy', 8),
    ]);

    expect(changes.get('APP_STORE')).toEqual([day(8)]);
  });

  it('keeps the stores apart', () => {
    const changes = revisionChanges([
      epoch('APP_STORE', 'app_store:1:direct', 1),
      epoch('GOOGLE_PLAY', 'google_play:1:direct', 1),
      epoch('GOOGLE_PLAY', 'google_play:2:direct', 5),
    ]);

    expect(changes.get('APP_STORE') ?? []).toEqual([]);
    expect(changes.get('GOOGLE_PLAY')).toEqual([day(5)]);
  });

  it('finds nothing in one epoch or none', () => {
    expect(
      revisionChanges([epoch('APP_STORE', 'app_store:1:direct', 1)]).get(
        'APP_STORE',
      ) ?? [],
    ).toEqual([]);
    expect(revisionChanges([]).size).toBe(0);
  });

  it('counts a revision that became unreadable, but not two unreadable ones', () => {
    expect(
      revisionChanges([
        epoch('APP_STORE', 'app_store:1:direct', 1),
        epoch('APP_STORE', 'garbage', 2),
      ]).get('APP_STORE'),
    ).toEqual([day(2)]);
    expect(
      revisionChanges([
        epoch('APP_STORE', 'garbage', 1),
        epoch('APP_STORE', 'other', 2),
      ]).get('APP_STORE') ?? [],
    ).toEqual([]);
  });
});

describe('loadRevisionChanges', () => {
  it('reads the epochs of each store in order and finds their changes', async () => {
    const rows = [
      epoch('APP_STORE', 'app_store:1:direct', 1),
      epoch('APP_STORE', 'app_store:2:direct', 4),
    ];
    const findMany = jest.fn(() => Promise.resolve(rows));

    const changes = await loadRevisionChanges({
      searchSourceEpoch: { findMany },
    } as never);

    expect(findMany).toHaveBeenCalledWith({
      orderBy: [{ store: 'asc' }, { firstSeenAt: 'asc' }],
    });
    expect(changes).toEqual(revisionChanges(rows));
  });
});
