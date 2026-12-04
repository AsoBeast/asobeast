import {
  listsNoApps,
  SERP_DEPTH,
  type SerpEntryItem,
  type SerpKeywordPlacement,
  type SerpSnapshot,
  type Store,
  type TrackedKeywordItem,
} from "@asobeast/shared";
import type { Moved } from "@/components/movement/movement-text";
import { secondTextOf } from "./listing-line";
import { serpRole, type SerpViewer } from "./serp-csv";

export type PositionSummary =
  | { kind: "listed"; position: number; moved: Moved }
  | { kind: "deeper"; position: number; listed: number }
  | { kind: "notFound"; depth: number }
  | { kind: "noApps" }
  | { kind: "absent" };

export interface PlacementSummary {
  inTitle: number;
  of: number;
  inSecond: number;
  secondKnown: number;
}

export type RatingSummary =
  | { kind: "median"; value: number }
  | { kind: "average"; value: number }
  | { kind: "none" };

export interface SerpSummaryFacts {
  position: PositionSummary;
  placements: PlacementSummary | null;
  ratings: RatingSummary;
  newerNoApps: string | null;
}

type CheckedKeyword = Pick<
  TrackedKeywordItem,
  "latestPosition" | "latestDepth" | "latestResultCount" | "latestCheckedOn"
>;

export const KEYWORD_IN_TIPS: Record<Store, string> = {
  APP_STORE:
    "How many of the top 10 hold every word of the keyword in their title, in any order. AsoBeast knows subtitles only for your apps and competitors, from their captured listings. A competitor in the top 10 without the keyword in either is marked Outlier, though it may still hold the keyword in its private keyword field.",
  GOOGLE_PLAY:
    "How many of the top 10 hold every word of the keyword in their title, in any order. AsoBeast knows short descriptions from the captured listings of your apps and competitors, and for other apps from the store details its keyword scores read in the last 16 days. A competitor in the top 10 without the keyword in either is marked Outlier, though it may still hold the keyword in its long description.",
};

export const movedOf = (entry: SerpEntryItem): Moved => ({
  movement: entry.movement ?? "none",
  delta: entry.delta ?? null,
  previous: entry.previous ?? null,
});

export const isNewestDay = (snapshot: SerpSnapshot): boolean =>
  snapshot.dates === undefined || snapshot.date === snapshot.dates[0];

const describesLatestCheck = (
  snapshot: SerpSnapshot,
  keyword: CheckedKeyword,
): boolean =>
  snapshot.date === null || (keyword.latestCheckedOn ?? "") <= snapshot.date;

function positionOf(
  snapshot: SerpSnapshot,
  viewer: SerpViewer,
  keyword: CheckedKeyword | undefined,
): PositionSummary {
  const yours = snapshot.entries.find(
    (entry) => serpRole(entry, viewer) === "you",
  );
  if (yours) {
    return { kind: "listed", position: yours.position, moved: movedOf(yours) };
  }
  if (!keyword || !isNewestDay(snapshot)) return { kind: "absent" };
  if (!describesLatestCheck(snapshot, keyword)) return { kind: "absent" };
  const { latestPosition, latestDepth, latestResultCount } = keyword;
  if (latestPosition !== null && latestPosition > snapshot.entries.length) {
    return {
      kind: "deeper",
      position: latestPosition,
      listed: snapshot.entries.length,
    };
  }
  if (latestPosition === null && latestDepth !== null) {
    return listsNoApps(latestResultCount)
      ? { kind: "noApps" }
      : { kind: "notFound", depth: latestDepth };
  }
  return { kind: "absent" };
}

function newerNoAppsOf(
  snapshot: SerpSnapshot,
  keyword: CheckedKeyword | undefined,
): string | null {
  if (
    !keyword ||
    !isNewestDay(snapshot) ||
    describesLatestCheck(snapshot, keyword) ||
    !listsNoApps(keyword.latestResultCount)
  ) {
    return null;
  }
  return keyword.latestCheckedOn ?? null;
}

const countOf = (
  entries: readonly SerpEntryItem[],
  placements: readonly SerpKeywordPlacement[],
): number =>
  entries.filter(
    (entry) => entry.placement && placements.includes(entry.placement),
  ).length;

function placementsOf(
  topTen: readonly SerpEntryItem[],
  store: Store,
): PlacementSummary | null {
  const judged = topTen.some(
    (entry) => entry.titleMatch !== undefined || entry.placement !== undefined,
  );
  if (!judged) return null;
  const known = topTen.filter(
    (entry) => secondTextOf(entry, store) !== undefined,
  );
  return {
    inTitle: countOf(topTen, ["title", "both"]),
    of: topTen.length,
    inSecond: countOf(known, ["subtitle", "both"]),
    secondKnown: known.length,
  };
}

const present = (values: (number | null)[]): number[] =>
  values.filter((value): value is number => value !== null);

function ratingsOf(topTen: readonly SerpEntryItem[]): RatingSummary {
  const counts = present(topTen.map((entry) => entry.ratingCount)).sort(
    (a, b) => a - b,
  );
  if (counts.length > 0) {
    return {
      kind: "median",
      value: counts[Math.floor((counts.length - 1) / 2)],
    };
  }
  const ratings = present(topTen.map((entry) => entry.ratingAvg));
  if (ratings.length > 0) {
    const sum = ratings.reduce((total, rating) => total + rating, 0);
    return { kind: "average", value: sum / ratings.length };
  }
  return { kind: "none" };
}

export function serpSummary(
  snapshot: SerpSnapshot,
  viewer: SerpViewer,
  keyword?: CheckedKeyword,
): SerpSummaryFacts {
  const topTen = snapshot.entries.filter(
    (entry) => entry.position <= SERP_DEPTH,
  );
  return {
    position: positionOf(snapshot, viewer, keyword),
    placements: placementsOf(topTen, viewer.store),
    ratings: ratingsOf(topTen),
    newerNoApps: newerNoAppsOf(snapshot, keyword),
  };
}
