import { renderToStaticMarkup } from "react-dom/server";
import type { DailyRunDay } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { missedDays, newestMissed, NoDailyRunNote } from "./daily-runs";

const dayOf = (date: string, state: DailyRunDay["state"]): DailyRunDay => ({
  date,
  state,
  startedAt: null,
  completedAt: null,
});

describe("missedDays", () => {
  it("is empty while nothing was read", () => {
    expect(missedDays(undefined)).toEqual(new Set());
  });

  it("keeps the days the daily run missed", () => {
    const runs = {
      days: [
        dayOf("2026-12-01", "ran"),
        dayOf("2026-12-02", "missed"),
        dayOf("2026-12-03", "missed"),
      ],
    };

    expect(missedDays(runs)).toEqual(new Set(["2026-12-02", "2026-12-03"]));
  });
});

describe("newestMissed", () => {
  it("answers nothing when no day was missed", () => {
    expect(newestMissed(new Set())).toBeUndefined();
  });

  it("answers the latest missed day whatever the order", () => {
    expect(
      newestMissed(new Set(["2026-12-03", "2026-12-06", "2026-12-01"])),
    ).toBe("2026-12-06");
  });
});

describe("NoDailyRunNote", () => {
  it("says a missed day had no daily run", () => {
    const markup = renderToStaticMarkup(
      <NoDailyRunNote day="2026-12-02" missed={new Set(["2026-12-02"])} />,
    );

    expect(markup).toContain("<span>No daily run that day</span>");
  });

  it("says nothing on a day the run happened", () => {
    expect(
      renderToStaticMarkup(
        <NoDailyRunNote day="2026-12-01" missed={new Set(["2026-12-02"])} />,
      ),
    ).toBe("");
  });

  it("says nothing while the days are unknown", () => {
    expect(
      renderToStaticMarkup(
        <NoDailyRunNote day="2026-12-02" missed={undefined} />,
      ),
    ).toBe("");
  });
});
