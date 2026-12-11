import { PeerComparisonStatus } from '@asobeast/shared';
import {
  anchoredOn,
  chainBackwards,
  DayLists,
  heldOn,
  PresenceDay,
  presenceDays,
  stepOf,
} from './peer-presence';
import { PeerCandidate } from './peer-selection';

export const MIN_LIVE_KEYWORDS = 10;
export const MIN_PEERS = 3;
export const MIN_FALL_POINTS = 1;

export interface PeerComparisonInput {
  ownStoreAppId: string;
  tracked: number;
  keywords: ReadonlyMap<string, DayLists>;
  days: readonly string[];
  peers: readonly PeerCandidate[];
  sameDeveloper: ReadonlySet<string>;
}

export interface PeerFigures {
  storeAppId: string;
  sameDeveloper: boolean;
  pooled: boolean;
  overlap: number;
  share: number | null;
  change: number | null;
}

export interface PeerDayFigures {
  date: string;
  live: number;
  own: number;
  peers: number | null;
  gained: number;
  lost: number;
}

export interface PeerComparisonFigures {
  status: PeerComparisonStatus;
  tracked: number;
  live: number;
  own: { share: number | null; change: number | null };
  pool: { peers: number; share: number | null; change: number | null } | null;
  fellLikeYou: number | null;
  peers: PeerFigures[];
  days: PeerDayFigures[];
}

interface Line {
  levels: number[];
  share: number;
  change: number;
}

const tenth = (value: number): number => {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
};

const isPooled = (
  peer: PeerCandidate,
  sameDeveloper: ReadonlySet<string>,
): boolean => peer.eligible && !sameDeveloper.has(peer.storeAppId);

function countedDays(days: readonly PresenceDay[]): PresenceDay[] {
  const first = days.findIndex(({ live }) => live > 0);
  const checked = days.flatMap((day, index) =>
    day.checked > 0 ? [index] : [],
  );
  const last = checked.at(-1);
  if (first === -1 || last === undefined) return [];
  return days.slice(first, last + 1);
}

function statusOf(
  tracked: number,
  days: readonly PresenceDay[],
): PeerComparisonStatus {
  if (tracked === 0) return 'noKeywords';
  const last = days.at(-1);
  return last === undefined || last.live < MIN_LIVE_KEYWORDS ? 'thin' : 'ready';
}

function lineOf(
  days: readonly PresenceDay[],
  apps: readonly string[],
  anchor: number,
  live: number,
): Line {
  const levels = chainBackwards(
    anchor,
    days.map((day) => stepOf(day, apps, live)),
  );
  return {
    levels,
    share: anchor,
    change: levels[levels.length - 1] - levels[0],
  };
}

function poolOf(
  days: readonly PresenceDay[],
  pool: readonly string[],
  shareOf: (storeAppId: string) => number,
  live: number,
): Line | null {
  if (pool.length < MIN_PEERS) return null;
  const anchor =
    pool.reduce((sum, storeAppId) => sum + shareOf(storeAppId), 0) /
    pool.length;
  return lineOf(days, pool, anchor, live);
}

function fellAlike(
  own: Line,
  pool: Line | null,
  pooledLines: readonly Line[],
): number | null {
  const ownChange = tenth(own.change);
  if (pool === null || ownChange > -MIN_FALL_POINTS) return null;
  return pooledLines.filter(({ change }) => tenth(change) <= ownChange / 2)
    .length;
}

function peerRow(
  peer: PeerCandidate,
  sameDeveloper: ReadonlySet<string>,
  line: Line | null,
): PeerFigures {
  return {
    storeAppId: peer.storeAppId,
    sameDeveloper: sameDeveloper.has(peer.storeAppId),
    pooled: isPooled(peer, sameDeveloper),
    overlap: peer.overlap,
    share: line === null ? null : tenth(line.share),
    change: line === null ? null : tenth(line.change),
  };
}

function notReady(
  input: PeerComparisonInput,
  status: PeerComparisonStatus,
  live: number,
): PeerComparisonFigures {
  return {
    status,
    tracked: input.tracked,
    live,
    own: { share: null, change: null },
    pool: null,
    fellLikeYou: null,
    peers: input.peers.map((peer) => peerRow(peer, input.sameDeveloper, null)),
    days: [],
  };
}

function dayRows(
  days: readonly PresenceDay[],
  ownStoreAppId: string,
  own: Line,
  pool: Line | null,
): PeerDayFigures[] {
  return days.map((day, index) => {
    const moves = day.moves.get(ownStoreAppId);
    return {
      date: day.date,
      live: day.live,
      own: tenth(own.levels[index]),
      peers: pool === null ? null : tenth(pool.levels[index]),
      gained: moves?.gained ?? 0,
      lost: moves?.lost ?? 0,
    };
  });
}

export function comparePeers(
  input: PeerComparisonInput,
): PeerComparisonFigures {
  const counted = countedDays(presenceDays(input.keywords, input.days));
  const status = statusOf(input.tracked, counted);
  const last = counted.at(-1);
  if (status !== 'ready' || last === undefined) {
    return notReady(input, status, last?.live ?? 0);
  }
  const keywords = anchoredOn(input.keywords, last.date);
  const days = presenceDays(
    keywords,
    counted.map(({ date }) => date),
  );
  const { live, held } = heldOn(keywords, last.date);
  const shareOf = (storeAppId: string): number =>
    ((held.get(storeAppId) ?? 0) / live) * 100;
  const lineFor = (storeAppId: string): Line =>
    lineOf(days, [storeAppId], shareOf(storeAppId), live);
  const own = lineFor(input.ownStoreAppId);
  const peerLines = input.peers.map((peer) => lineFor(peer.storeAppId));
  const pooled = input.peers.flatMap((peer, index) =>
    isPooled(peer, input.sameDeveloper)
      ? [{ storeAppId: peer.storeAppId, line: peerLines[index] }]
      : [],
  );
  const pool = poolOf(
    days,
    pooled.map(({ storeAppId }) => storeAppId),
    shareOf,
    live,
  );
  return {
    status,
    tracked: input.tracked,
    live,
    own: { share: tenth(own.share), change: tenth(own.change) },
    pool:
      pool === null
        ? null
        : {
            peers: pooled.length,
            share: tenth(pool.share),
            change: tenth(pool.change),
          },
    fellLikeYou: fellAlike(
      own,
      pool,
      pooled.map(({ line }) => line),
    ),
    peers: input.peers.map((peer, index) =>
      peerRow(peer, input.sameDeveloper, peerLines[index]),
    ),
    days: dayRows(days, input.ownStoreAppId, own, pool),
  };
}
