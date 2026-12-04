import { renderToStaticMarkup } from "react-dom/server";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { describe, expect, it } from "vitest";
import type { ComparedKeyword, RankingsComparison } from "@asobeast/shared";
import { CompareLists } from "./CompareLists";

const row = (
  keywordId: string,
  over: Partial<ComparedKeyword> = {},
): ComparedKeyword => ({
  keywordId,
  text: keywordId,
  country: "us",
  from: 14,
  fromDepth: 200,
  to: 6,
  toDepth: 200,
  isNew: false,
  ...over,
});

const COMPARISON = {
  enteredTopTen: [
    row("focus timer"),
    row("deep work", { from: null, fromDepth: null, to: 9, isNew: true }),
  ],
  leftTopTen: [row("pomodoro", { from: 6, to: 12, country: "de" })],
  newlyRanked: [],
  noLongerRanked: [row("focus music", { from: 4, to: null })],
} as unknown as RankingsComparison;

const render = ({
  search = "",
  country,
  fromDay = "2026-11-01",
}: {
  search?: string;
  country?: string;
  fromDay?: string;
}) =>
  renderToStaticMarkup(
    <NuqsTestingAdapter searchParams={search}>
      <CompareLists
        id="app-1"
        country={country}
        comparison={COMPARISON}
        fromDay={fromDay}
        toDay="2026-12-01"
      />
    </NuqsTestingAdapter>,
  );

describe("CompareLists", () => {
  it("counts each list in its tab", () => {
    const markup = render({});

    for (const label of [
      "Entered top 10 · 2",
      "Left top 10 · 1",
      "Started ranking · 0",
      "Stopped ranking · 1",
    ]) {
      expect(markup).toContain(`>${label}</button>`);
    }
  });

  it("opens on entered and keeps the api order", () => {
    const markup = render({});

    expect(markup.indexOf(">focus timer<")).toBeLessThan(
      markup.indexOf(">deep work<"),
    );
    expect(markup).toContain(">New → </span>");
    expect(markup).not.toContain(">pomodoro<");
  });

  it("shows the list the address names", () => {
    const markup = render({ search: "?compareList=unranked" });

    expect(markup).toContain(">focus music<");
    expect(markup).not.toContain(">focus timer<");
  });

  it("words an empty list", () => {
    expect(render({ search: "?compareList=ranked" })).toContain(
      "No keyword started ranking between these days.",
    );
  });

  it("links a keyword to its chart in the same market", () => {
    expect(render({ country: "us" })).toContain(
      'href="/apps/app-1/rankings?keywords=focus+timer&amp;country=us"',
    );
  });

  it("names the market of a keyword when every market is shown", () => {
    const markup = render({ search: "?compareList=left" });

    expect(markup).toContain(">de</span>");
    expect(
      render({ search: "?compareList=left", country: "de" }),
    ).not.toContain(">de</span>");
  });

  it("says both dates read one day", () => {
    expect(render({ fromDay: "2026-12-01" })).toContain(
      "Both dates read the check of Dec 1, 2026. Pick an earlier From day.",
    );
  });
});
