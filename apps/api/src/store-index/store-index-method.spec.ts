import { SERP_DEPTH } from '@asobeast/shared';
import {
  BASELINE_DAYS,
  INDEX_DEPTH,
  MIN_BASELINE_DAYS,
  MIN_BASELINED_KEYWORDS,
  MIN_COVERAGE,
  MIN_LIST_LENGTH,
  MOVED_MARGIN,
  RBO_PERSISTENCE,
  STORE_INDEX_METHOD,
  STORE_INDEX_SKIPS,
} from './store-index-method';

describe('store index method', () => {
  it('pins the parameters the method name stands for', () => {
    expect(STORE_INDEX_METHOD).toBe('rbo90-top10-v1');
    expect(RBO_PERSISTENCE).toBe(0.9);
    expect(INDEX_DEPTH).toBe(10);
    expect(INDEX_DEPTH).toBe(SERP_DEPTH);
    expect(MIN_LIST_LENGTH).toBe(5);
    expect(BASELINE_DAYS).toBe(28);
    expect(MIN_BASELINE_DAYS).toBe(14);
    expect(MOVED_MARGIN).toBe(0.02);
    expect(MIN_BASELINED_KEYWORDS).toBe(20);
    expect(MIN_COVERAGE).toBe(0.9);
    expect(STORE_INDEX_SKIPS).toEqual(['source-change', 'partial', 'thin']);
  });
});
