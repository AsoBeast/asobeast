import { STORES } from '@asobeast/shared';
import {
  SEARCH_REVISION,
  searchRevisionOf,
  searchSource,
} from './search-source';

describe('searchSource', () => {
  it('names the store, its revision and the egress', () => {
    expect(searchSource('APP_STORE', 'direct')).toBe('app_store:1:direct');
    expect(searchSource('GOOGLE_PLAY', 'proxy')).toBe('google_play:1:proxy');
  });

  it('has a revision for every store', () => {
    expect(Object.keys(SEARCH_REVISION).sort()).toEqual([...STORES].sort());
  });
});

describe('searchRevisionOf', () => {
  it('reads the revision of a source', () => {
    expect(searchRevisionOf('app_store:1:direct')).toBe(1);
    expect(searchRevisionOf('google_play:12:proxy')).toBe(12);
  });

  it.each([
    'app_store:x:direct',
    'app_store:1',
    'app_store::direct',
    'app_store:1:direct:more',
    '',
  ])('reads no revision from %p', (source) => {
    expect(searchRevisionOf(source)).toBeNull();
  });

  it('reads back the revision of every source it names', () => {
    for (const store of STORES) {
      for (const egress of ['direct', 'proxy'] as const) {
        expect(searchRevisionOf(searchSource(store, egress))).toBe(
          SEARCH_REVISION[store],
        );
      }
    }
  });
});
