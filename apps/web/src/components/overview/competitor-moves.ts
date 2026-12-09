import {
  formatRankPosition,
  listsNoApps,
  type CompetitorMove,
  type CompetitorMoveCheck,
  type CompetitorMoveKeyword,
  type CompetitorMoveKind,
} from "@asobeast/shared";
import { sectionLink } from "@/lib/app-sections";
import { formatCountry, formatNumber, pluralize } from "@/lib/format";

export const COMPETITOR_MOVES_SHOWN = 8;

export interface MoveLine {
  key: string;
  date: string;
  iconUrl: string | null;
  name: string;
  kindLabel: string;
  lead: string;
  keyword: string | null;
  tail: string;
  emptySearch: boolean;
  href: string;
}

type MoveWords = Pick<
  MoveLine,
  "kindLabel" | "lead" | "keyword" | "tail" | "emptySearch" | "href"
>;

const HOME_FACTS: ReadonlySet<CompetitorMoveKind> = new Set([
  "delisted",
  "version",
  "ratingSpike",
]);

const positionOf = (check: CompetitorMoveCheck): string =>
  formatRankPosition(check.position, check.depth, check.resultCount);

const listsNoAppsIn = (checks: readonly CompetitorMoveCheck[]): boolean =>
  checks.some(
    (check) => check.position === null && listsNoApps(check.resultCount),
  );

const marketOf = (keyword: CompetitorMoveKeyword): string =>
  ` in ${formatCountry(keyword.country)}`;

const keywordHref = (appId: string, keyword: CompetitorMoveKeyword) =>
  sectionLink(appId, "competitors", {
    country: keyword.country,
    keyword: keyword.id,
  });

function ratingLead(added: number, usual: number): string {
  const gained = ` gained ${formatNumber(added)} ratings in a day`;
  const typical = Math.round(usual);
  if (typical < 1) return `${gained}, where it usually gains none`;
  const ratio = formatNumber(Math.round(added / typical));
  return `${gained}, about ${ratio} times its usual ${formatNumber(typical)}`;
}

function wordsOf(move: CompetitorMove, appId: string): MoveWords | null {
  const competitorId = move.competitor.id;
  switch (move.kind) {
    case "delisted":
      return {
        kindLabel: "Left the store",
        lead: " is no longer in the store",
        keyword: null,
        tail: "",
        emptySearch: false,
        href: sectionLink(competitorId, ""),
      };
    case "version":
      return {
        kindLabel: "Release",
        lead: ` shipped version ${move.to}`,
        keyword: null,
        tail: "",
        emptySearch: false,
        href: sectionLink(competitorId, "changes"),
      };
    case "ratingSpike":
      return {
        kindLabel: "Rating jump",
        lead: ratingLead(move.added, move.usual),
        keyword: null,
        tail: "",
        emptySearch: false,
        href: sectionLink(competitorId, "", { visView: "rating" }),
      };
    case "overtook":
      return {
        kindLabel: "Passed you",
        lead: " passed you for ",
        keyword: move.keyword.text,
        tail: `${marketOf(move.keyword)}, now ${positionOf(move.them)} and you ${positionOf(move.you)}`,
        emptySearch: listsNoAppsIn([move.them, move.you]),
        href: keywordHref(appId, move.keyword),
      };
    case "enteredTopTen":
    case "leftTopTen":
      return {
        kindLabel:
          move.kind === "enteredTopTen"
            ? "Entered the top 10"
            : "Left the top 10",
        lead:
          move.kind === "enteredTopTen"
            ? " entered the top 10 for "
            : " left the top 10 for ",
        keyword: move.keyword.text,
        tail: `${marketOf(move.keyword)}, ${positionOf(move.from)} → ${positionOf(move.to)}`,
        emptySearch: listsNoAppsIn([move.from, move.to]),
        href: keywordHref(appId, move.keyword),
      };
    default:
      return null;
  }
}

const keywordIdOf = (move: CompetitorMove): string =>
  "keyword" in move ? move.keyword.id : "";

export function moveLine(move: CompetitorMove, appId: string): MoveLine | null {
  const words = wordsOf(move, appId);
  if (words === null) return null;
  return {
    ...words,
    key: [move.kind, move.competitor.id, move.date, keywordIdOf(move)].join(
      ":",
    ),
    date: move.date,
    iconUrl: move.competitor.iconUrl,
    name: move.competitor.name ?? "A competitor",
  };
}

export function movesInScope(
  moves: readonly CompetitorMove[],
  country: string | undefined,
): CompetitorMove[] {
  if (country === undefined) return [...moves];
  return moves.filter(
    (move) =>
      HOME_FACTS.has(move.kind) ||
      ("keyword" in move && move.keyword.country === country),
  );
}

export function moveCount(count: number): string {
  return pluralize(count, "move");
}
