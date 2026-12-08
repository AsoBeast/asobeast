import { invariantFailures } from './advice-invariants.fixture';
import { listingMatrix } from './listing-matrix.fixture';

const NOW = new Date('2026-12-08T12:00:00Z');

describe('listing advice over a matrix of listings', () => {
  it.each(listingMatrix())('$name keeps every invariant', ({ listing }) => {
    expect(invariantFailures(listing, NOW)).toEqual([]);
  });
});
