import { DayLists } from './peer-presence';

export const PEER_LIMIT = 10;
export const MIN_PEER_KEYWORDS = 5;
export const MIN_PEER_KEYWORD_SHARE = 0.05;

export interface PeerCandidate {
  storeAppId: string;
  presence: number;
  overlap: number;
  competitor: boolean;
  eligible: boolean;
}

interface Tally {
  listed: number;
  presence: Map<string, number>;
  overlap: Map<string, number>;
}

const increment = (counts: Map<string, number>, app: string): void => {
  counts.set(app, (counts.get(app) ?? 0) + 1);
};

export const overlapFloor = (keywordsListed: number): number =>
  Math.max(
    MIN_PEER_KEYWORDS,
    Math.ceil(MIN_PEER_KEYWORD_SHARE * keywordsListed),
  );

function tallyApps(
  keywords: ReadonlyMap<string, DayLists>,
  days: readonly string[],
): Tally {
  const tally: Tally = { listed: 0, presence: new Map(), overlap: new Map() };
  for (const lists of keywords.values()) {
    const seen = new Set<string>();
    let listed = false;
    for (const day of days) {
      const list = lists.get(day);
      if (list === undefined) continue;
      listed = true;
      for (const app of list) {
        increment(tally.presence, app);
        seen.add(app);
      }
    }
    if (listed) tally.listed += 1;
    for (const app of seen) increment(tally.overlap, app);
  }
  return tally;
}

const byCodeUnits = (a: string, b: string): number =>
  Number(a > b) - Number(a < b);

const byPresence = (a: PeerCandidate, b: PeerCandidate): number =>
  b.presence - a.presence || byCodeUnits(a.storeAppId, b.storeAppId);

export function selectPeers(
  keywords: ReadonlyMap<string, DayLists>,
  days: readonly string[],
  ownStoreAppId: string,
  competitorStoreAppIds: readonly string[],
): PeerCandidate[] {
  const tally = tallyApps(keywords, days);
  const floor = overlapFloor(tally.listed);
  const competitors = new Set(competitorStoreAppIds);
  competitors.delete(ownStoreAppId);
  const candidate = (storeAppId: string): PeerCandidate => {
    const overlap = tally.overlap.get(storeAppId) ?? 0;
    return {
      storeAppId,
      presence: tally.presence.get(storeAppId) ?? 0,
      overlap,
      competitor: competitors.has(storeAppId),
      eligible: overlap >= floor,
    };
  };
  const others = [...tally.presence.keys()]
    .filter((id) => id !== ownStoreAppId && !competitors.has(id))
    .map(candidate)
    .filter(({ eligible }) => eligible)
    .sort(byPresence)
    .slice(0, PEER_LIMIT);
  return [...[...competitors].map(candidate).sort(byPresence), ...others];
}
