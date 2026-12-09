import { describe, expect, it } from 'vitest';
import { PEER_COMPARISON_STATUSES, PeerComparison } from './peer-comparison';

const comparison = {
  country: 'us',
  from: '2026-11-01',
  to: '2026-11-30',
  status: 'ready',
  keywords: 20,
  live: 20,
  own: { share: 60, change: -40 },
  pool: { peers: 5, share: 100, change: 0 },
  fellLikeYou: 0,
  peers: [
    {
      storeAppId: 'com.peer.app',
      title: 'Peer',
      iconUrl: null,
      competitorId: null,
      sameDeveloper: false,
      pooled: true,
      keywords: 20,
      share: 100,
      change: 0,
    },
  ],
  days: [
    { date: '2026-11-30', live: 20, own: 60, peers: 100, gained: 0, lost: 8 },
  ],
  searchChanges: [],
} satisfies PeerComparison;

describe('peer comparison contract', () => {
  it('names the statuses in order', () => {
    expect(PEER_COMPARISON_STATUSES).toEqual(['ready', 'thin', 'noKeywords']);
  });

  it('describes a comparison with a pooled peer line', () => {
    expect(comparison.pool.peers).toBe(5);
    expect(comparison.days[0].lost).toBe(8);
  });
});
