import { STORES } from '@asobeast/shared';
import { SEARCH_REVISION, searchSource } from './search-source';

describe('searchSource', () => {
  it('names the store, its revision and the egress', () => {
    expect(searchSource('APP_STORE', 'direct')).toBe('app_store:1:direct');
    expect(searchSource('GOOGLE_PLAY', 'proxy')).toBe('google_play:1:proxy');
  });

  it('has a revision for every store', () => {
    expect(Object.keys(SEARCH_REVISION).sort()).toEqual([...STORES].sort());
  });
});
