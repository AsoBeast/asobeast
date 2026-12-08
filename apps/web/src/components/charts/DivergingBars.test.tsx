import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DivergingFooter } from "./DivergingBars";
import type { DivergingRow } from "./diverging-trend";

const MISSED = "2026-12-02";

const rowOf = (checked: boolean): DivergingRow => ({
  date: MISSED,
  checked,
  up: 1,
  down: 1,
});

const noted = (date: string) =>
  date === MISSED ? <span>No daily run that day</span> : null;

describe("DivergingFooter", () => {
  it("says an unchecked day was not checked, then its notes", () => {
    const markup = renderToStaticMarkup(
      <DivergingFooter row={rowOf(false)} notes={noted} />,
    );

    expect(markup).toContain("Not checked");
    expect(markup.indexOf("Not checked")).toBeLessThan(
      markup.indexOf("No daily run that day"),
    );
  });

  it("adds only the notes on a checked day", () => {
    const markup = renderToStaticMarkup(
      <DivergingFooter row={rowOf(true)} notes={noted} />,
    );

    expect(markup).toContain("No daily run that day");
    expect(markup).not.toContain("Not checked");
  });
});
