import { describe, expect, it } from "vitest";
import type { ComparedKeyword, RankingsComparison } from "@asobeast/shared";
import { comparisonCsv, comparisonFilename } from "./comparison-csv";

const row = (
  text: string,
  over: Partial<ComparedKeyword> = {},
): ComparedKeyword => ({
  keywordId: text,
  text,
  country: "us",
  from: 14,
  fromDepth: 200,
  to: 6,
  toDepth: 200,
  isNew: false,
  ...over,
});

const comparison = (
  lists: Partial<RankingsComparison> = {},
): RankingsComparison =>
  ({
    from: { day: "2026-11-01" },
    to: { day: "2026-12-01" },
    enteredTopTen: [],
    leftTopTen: [],
    newlyRanked: [],
    noLongerRanked: [],
    ...lists,
  }) as unknown as RankingsComparison;

const lines = (csv: string) => csv.trim().split(/\r?\n/);

describe("comparisonCsv", () => {
  it("writes one row per listed keyword with the list it is in", () => {
    expect(
      lines(
        comparisonCsv(
          comparison({
            enteredTopTen: [row("focus timer")],
            leftTopTen: [row("pomodoro", { from: 6, to: 12 })],
          }),
        ),
      ),
    ).toEqual([
      "list,keyword,country,from,to,new",
      "Entered top 10,focus timer,us,14,6,",
      "Left top 10,pomodoro,us,6,12,",
    ]);
  });

  it("writes a keyword in two lists twice", () => {
    const studyTimer = row("study timer", { from: null, to: 7 });

    expect(
      lines(
        comparisonCsv(
          comparison({
            enteredTopTen: [studyTimer],
            newlyRanked: [studyTimer],
          }),
        ),
      ).slice(1),
    ).toEqual([
      "Entered top 10,study timer,us,>200,7,",
      "Started ranking,study timer,us,>200,7,",
    ]);
  });

  it("leaves the from position of a new keyword empty", () => {
    expect(
      lines(
        comparisonCsv(
          comparison({
            newlyRanked: [
              row("deep work", {
                from: null,
                fromDepth: null,
                to: 9,
                isNew: true,
              }),
            ],
          }),
        ),
      )[1],
    ).toBe("Started ranking,deep work,us,,9,yes");
  });

  it("prints the depth bound and no apps as the chart export does", () => {
    expect(
      lines(
        comparisonCsv(
          comparison({
            noLongerRanked: [
              row("focus music", { from: 4, to: null }),
              row("productivity app", {
                from: 55,
                to: null,
                toResultCount: 0,
              }),
            ],
          }),
        ),
      ).slice(1),
    ).toEqual([
      "Stopped ranking,focus music,us,4,>200,",
      "Stopped ranking,productivity app,us,55,No apps,",
    ]);
  });

  it("names the file after both days", () => {
    expect(comparisonFilename("app-1", comparison())).toMatch(
      /^rankings-compare-app-1-2026-11-01-2026-12-01-\d{4}-\d{2}-\d{2}\.csv$/,
    );
  });
});
