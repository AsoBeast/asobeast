import type {
  CompetitorMove,
  CompetitorMoveApp,
  CompetitorMoveCheck,
  CompetitorMoveKeyword,
} from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  COMPETITOR_MOVES_SHOWN,
  moveCount,
  moveLine,
  movesInScope,
} from "./competitor-moves";

const TODAY = "2026-12-09";

const RIVAL: CompetitorMoveApp = {
  id: "comp-1",
  name: "Rival Focus",
  iconUrl: "https://example.test/rival.png",
};

const UNNAMED: CompetitorMoveApp = { id: "comp-2", name: null, iconUrl: null };

const keyword = (country: string): CompetitorMoveKeyword => ({
  id: `kw-${country}`,
  text: "focus timer",
  country,
});

const check = (
  position: number | null,
  overrides: Partial<CompetitorMoveCheck> = {},
): CompetitorMoveCheck => ({
  date: TODAY,
  position,
  depth: 200,
  resultCount: null,
  ...overrides,
});

const VERSION: CompetitorMove = {
  kind: "version",
  date: TODAY,
  competitor: RIVAL,
  from: "2.0",
  to: "2.1",
};

const DELISTED: CompetitorMove = {
  kind: "delisted",
  date: "2026-12-08",
  competitor: UNNAMED,
};

const spike = (added: number, usual: number): CompetitorMove => ({
  kind: "ratingSpike",
  date: TODAY,
  competitor: RIVAL,
  added,
  usual,
});

const OVERTOOK: CompetitorMove = {
  kind: "overtook",
  date: TODAY,
  competitor: RIVAL,
  keyword: keyword("us"),
  you: check(11),
  them: check(8),
};

const entered = (country: string): CompetitorMove => ({
  kind: "enteredTopTen",
  date: TODAY,
  competitor: RIVAL,
  keyword: keyword(country),
  from: check(null, { date: "2026-12-08" }),
  to: check(6),
});

const LEFT: CompetitorMove = {
  kind: "leftTopTen",
  date: TODAY,
  competitor: RIVAL,
  keyword: keyword("us"),
  from: check(7, { date: "2026-12-07" }),
  to: check(null, { resultCount: 0 }),
};

const sentence = (move: CompetitorMove): string | null => {
  const line = moveLine(move, "app-1");
  return line === null
    ? null
    : `${line.name}${line.lead}${line.keyword ?? ""}${line.tail}`;
};

describe("moveLine", () => {
  it("words a delisting and names an unnamed competitor", () => {
    expect(sentence(DELISTED)).toBe("A competitor is no longer in the store");
    expect(moveLine(DELISTED, "app-1")).toMatchObject({
      kindLabel: "Left the store",
      keyword: null,
      iconUrl: null,
      date: "2026-12-08",
    });
  });

  it("words a release", () => {
    expect(sentence(VERSION)).toBe("Rival Focus shipped version 2.1");
    expect(moveLine(VERSION, "app-1")).toMatchObject({
      kindLabel: "Release",
      iconUrl: RIVAL.iconUrl,
    });
  });

  it("words a rating jump against its usual gain", () => {
    expect(sentence(spike(160, 20))).toBe(
      "Rival Focus gained 160 ratings in a day, about 8 times its usual 20",
    );
    expect(sentence(spike(1450, 4.6))).toBe(
      "Rival Focus gained 1,450 ratings in a day, about 290 times its usual 5",
    );
    expect(sentence(spike(20, 0.5))).toBe(
      "Rival Focus gained 20 ratings in a day, about 20 times its usual 1",
    );
    expect(moveLine(spike(160, 20), "app-1")?.kindLabel).toBe("Rating jump");
  });

  it("says a competitor usually gains none when its usual rounds to 0", () => {
    expect(sentence(spike(40, 0))).toBe(
      "Rival Focus gained 40 ratings in a day, where it usually gains none",
    );
    expect(sentence(spike(40, 0.4))).toBe(
      "Rival Focus gained 40 ratings in a day, where it usually gains none",
    );
  });

  it("words a pass with both positions and the market's name", () => {
    expect(sentence(OVERTOOK)).toBe(
      "Rival Focus passed you for focus timer in United States, now 8 and you 11",
    );
    expect(moveLine(OVERTOOK, "app-1")).toMatchObject({
      kindLabel: "Passed you",
      lead: " passed you for ",
      keyword: "focus timer",
    });
  });

  it("reads a position not found within depth as the bound", () => {
    expect(sentence(entered("de"))).toBe(
      "Rival Focus entered the top 10 for focus timer in Germany, >200 → 6",
    );
    expect(moveLine(entered("de"), "app-1")?.kindLabel).toBe(
      "Entered the top 10",
    );
  });

  it("reads a search the store listed no apps for as No apps", () => {
    expect(sentence(LEFT)).toBe(
      "Rival Focus left the top 10 for focus timer in United States, 7 → No apps",
    );
    expect(moveLine(LEFT, "app-1")?.kindLabel).toBe("Left the top 10");
  });

  it("explains a search the store listed no apps for", () => {
    expect(moveLine(LEFT, "app-1")?.emptySearch).toBe(true);
    expect(moveLine(entered("de"), "app-1")?.emptySearch).toBe(false);
    expect(moveLine(VERSION, "app-1")?.emptySearch).toBe(false);
  });

  it("links each move to where it is explained", () => {
    expect(moveLine(DELISTED, "app-1")?.href).toBe("/apps/comp-2");
    expect(moveLine(VERSION, "app-1")?.href).toBe("/apps/comp-1/changes");
    expect(moveLine(spike(160, 20), "app-1")?.href).toBe(
      "/apps/comp-1?visView=rating",
    );
    expect(moveLine(OVERTOOK, "app-1")?.href).toBe(
      "/apps/app-1/competitors?country=us&keyword=kw-us",
    );
    expect(moveLine(LEFT, "app-1")?.href).toBe(
      "/apps/app-1/competitors?country=us&keyword=kw-us",
    );
    expect(moveLine(entered("de"), "app-1")?.href).toBe(
      "/apps/app-1/competitors?country=de&keyword=kw-de",
    );
  });

  it("keys each line by its move", () => {
    const keys = [
      DELISTED,
      VERSION,
      spike(160, 20),
      OVERTOOK,
      entered("de"),
      entered("us"),
      LEFT,
    ].map((move) => moveLine(move, "app-1")?.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("renders nothing for a kind it does not know", () => {
    const unknown = {
      kind: "featured",
      date: TODAY,
      competitor: RIVAL,
    } as unknown as CompetitorMove;

    expect(moveLine(unknown, "app-1")).toBeNull();
  });
});

describe("movesInScope", () => {
  const moves: CompetitorMove[] = [
    { ...VERSION, competitor: { ...RIVAL, id: "comp-de" } },
    DELISTED,
    spike(160, 20),
    OVERTOOK,
    entered("de"),
    LEFT,
  ];

  it("keeps every move across markets", () => {
    expect(movesInScope(moves, undefined)).toEqual(moves);
  });

  it("keeps the home facts and that market's keyword moves", () => {
    expect(movesInScope(moves, "us").map((move) => move.kind)).toEqual([
      "version",
      "delisted",
      "ratingSpike",
      "overtook",
      "leftTopTen",
    ]);
    expect(movesInScope(moves, "de").map((move) => move.kind)).toEqual([
      "version",
      "delisted",
      "ratingSpike",
      "enteredTopTen",
    ]);
  });

  it("keeps only the home facts in a market without keyword moves", () => {
    expect(movesInScope(moves, "pl").map((move) => move.kind)).toEqual([
      "version",
      "delisted",
      "ratingSpike",
    ]);
  });
});

describe("moveCount", () => {
  it("counts moves", () => {
    expect(moveCount(1)).toBe("1 move");
    expect(moveCount(6)).toBe("6 moves");
  });

  it("shows eight moves before Show all", () => {
    expect(COMPETITOR_MOVES_SHOWN).toBe(8);
  });
});
