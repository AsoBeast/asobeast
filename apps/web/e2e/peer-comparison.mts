import { QUERY_BOUNDS } from "@asobeast/shared";
import type {
  PeerComparison,
  PeerComparisonApp,
  PeerComparisonDay,
} from "@asobeast/shared";
import { utcDaysAgo } from "./fixtures.mts";

export const PEERS_STATE_COOKIE = "e2e-peers";
export const PEERS_FALL_DAYS_AGO = 6;
export const PEERS_SEARCH_CHANGE_DAYS_AGO = 12;
export const PEERS_SEARCH_CHANGE_SPAN = 4;

export const PEERS_STATES = [
  "fall",
  "wave",
  "thin",
  "fewPeers",
  "fewDays",
  "noKeywords",
] as const;
export type PeersState = (typeof PEERS_STATES)[number];

const DAY_MS = 86_400_000;
const LIVE = 120;
const TRACKED = 130;
const OWN_BEFORE = 64.2;
const OWN_AFTER = 45.8;
const PEERS_BEFORE = 51;
const PEERS_AFTER_WAVE = 33.1;
const LOST_ON_FALL = 22;
const PEER_WIGGLE = 0.4;
const WIGGLE_UP_DAYS_AGO = 10;
const WIGGLE_DOWN_DAYS_AGO = 3;

interface PeerSeed {
  title: string;
  competitorId?: string;
  sameDeveloper?: boolean;
  pooled: boolean;
  keywords: number;
  share: number;
  change: number;
}

const PEER_SEEDS: PeerSeed[] = [
  {
    title: "Rival Focus",
    competitorId: "comp-1",
    pooled: true,
    keywords: 64,
    share: 38.3,
    change: 0.8,
  },
  {
    title: "Rival Notes",
    competitorId: "comp-2",
    pooled: false,
    keywords: 4,
    share: 2.5,
    change: 0,
  },
  {
    title: "Focus Twin",
    sameDeveloper: true,
    pooled: false,
    keywords: 41,
    share: 21.7,
    change: -15.8,
  },
  ...Array.from({ length: 7 }, (_, index) => ({
    title: `Peer app ${index + 1}`,
    pooled: true,
    keywords: 58 - index * 6,
    share: 30 - index * 3,
    change: index % 2 === 0 ? 0.4 : -0.6,
  })),
];

const WAVE_CHANGES = [-17.2, -0.4, -15.8, -16.1, -14.9, -12.5, -0.2, -11.3];

function peersOf(state: PeersState): PeerComparisonApp[] {
  let pooledIndex = 0;
  return PEER_SEEDS.map((seed, index) => {
    const change =
      state === "wave" && seed.pooled
        ? WAVE_CHANGES[pooledIndex++]
        : seed.change;
    return {
      storeAppId: `peer.${index + 1}`,
      title: seed.title,
      iconUrl: null,
      competitorId: seed.competitorId ?? null,
      sameDeveloper: seed.sameDeveloper ?? false,
      pooled: state === "fewPeers" ? false : seed.pooled,
      keywords: seed.keywords,
      share: seed.share,
      change,
    };
  });
}

function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += DAY_MS) {
    dates.push(new Date(at).toISOString().slice(0, 10));
  }
  return dates;
}

function peerLevel(date: string, state: PeersState): number | null {
  if (state === "fewPeers") return null;
  const fallen = date >= utcDaysAgo(PEERS_FALL_DAYS_AGO);
  if (state === "wave" && fallen) return PEERS_AFTER_WAVE;
  if (date === utcDaysAgo(WIGGLE_UP_DAYS_AGO))
    return PEERS_BEFORE + PEER_WIGGLE;
  if (date === utcDaysAgo(WIGGLE_DOWN_DAYS_AGO)) {
    return PEERS_BEFORE - PEER_WIGGLE;
  }
  return PEERS_BEFORE;
}

function dayOf(date: string, state: PeersState): PeerComparisonDay {
  const fallDay = date === utcDaysAgo(PEERS_FALL_DAYS_AGO);
  return {
    date,
    live: LIVE,
    own: date >= utcDaysAgo(PEERS_FALL_DAYS_AGO) ? OWN_AFTER : OWN_BEFORE,
    peers: peerLevel(date, state),
    gained: 0,
    lost: fallDay ? LOST_ON_FALL : 0,
  };
}

function rounded(value: number): number {
  return Math.round(value * 10) / 10;
}

const FELL_LIKE_YOU: Record<PeersState, number | null> = {
  fall: 0,
  wave: 6,
  fewPeers: null,
  fewDays: 0,
  thin: null,
  noKeywords: null,
};

function readyAnswer(
  base: Pick<PeerComparison, "country" | "from" | "to">,
  state: PeersState,
): PeerComparison {
  const dates = datesBetween(base.from, base.to);
  const days = (state === "fewDays" ? dates.slice(-2) : dates).map((date) =>
    dayOf(date, state),
  );
  const first = days[0];
  const last = days[days.length - 1];
  const peers = peersOf(state);
  const pooled = peers.filter((peer) => peer.pooled).length;
  const searchChanges = Array.from(
    { length: PEERS_SEARCH_CHANGE_SPAN },
    (_, offset) => utcDaysAgo(PEERS_SEARCH_CHANGE_DAYS_AGO - offset),
  );
  return {
    ...base,
    status: "ready",
    keywords: TRACKED,
    live: LIVE,
    own: { share: last.own, change: rounded(last.own - first.own) },
    pool:
      state === "fewPeers" || last.peers === null || first.peers === null
        ? null
        : {
            share: last.peers,
            change: rounded(last.peers - first.peers),
            peers: pooled,
          },
    fellLikeYou: FELL_LIKE_YOU[state],
    peers,
    days,
    searchChanges:
      state === "wave"
        ? searchChanges.filter((date) => days.some((day) => day.date === date))
        : [],
  };
}

export function peersStateOf(value: string | undefined): PeersState {
  return PEERS_STATES.find((state) => state === value) ?? "fall";
}

export function peerComparisonFor(
  query: URLSearchParams,
  home: string,
  state: PeersState,
): PeerComparison {
  const to = query.get("to") ?? utcDaysAgo(0);
  const from =
    query.get("from") ??
    new Date(Date.parse(to) - QUERY_BOUNDS.peerComparisonDays.default * DAY_MS)
      .toISOString()
      .slice(0, 10);
  const base = { country: query.get("country") ?? home, from, to };
  const empty = {
    ...base,
    own: { share: null, change: null },
    pool: null,
    fellLikeYou: null,
    peers: [],
    days: [],
    searchChanges: [],
  };
  if (state === "noKeywords") {
    return { ...empty, status: "noKeywords", keywords: 0, live: 0 };
  }
  if (state === "thin") {
    return { ...empty, status: "thin", keywords: 9, live: 7 };
  }
  return readyAnswer(base, state);
}
