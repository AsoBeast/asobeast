import { renderToStaticMarkup } from "react-dom/server";
import type { DailyRunDay } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  missedDays,
  newestMissed,
  NoDailyRunNote,
  partialDays,
} from "./daily-runs";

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

describe("partialDays", () => {
  const ran = (date: string, completedAt: string | null): DailyRunDay => ({
    ...dayOf(date, "ran"),
    startedAt: `${date}T22:00:00.000Z`,
    completedAt,
  });

  it("is empty while nothing was read", () => {
    expect(partialDays(undefined)).toEqual(new Set());
  });

  it("keeps the days whose run finished after midnight UTC", () => {
    const runs = {
      days: [
        ran("2026-12-01", "2026-12-01T23:40:00.000Z"),
        ran("2026-12-02", "2026-12-03T01:10:00.000Z"),
        ran("2026-12-03", null),
        dayOf("2026-12-04", "missed"),
      ],
    };

    expect(partialDays(runs)).toEqual(new Set(["2026-12-02"]));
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

  it("says a partial day's run finished after midnight UTC", () => {
    const markup = renderToStaticMarkup(
      <NoDailyRunNote
        day="2026-12-02"
        missed={new Set()}
        partial={new Set(["2026-12-02"])}
      />,
    );

    expect(markup).toContain(
      "<span>The daily run finished after midnight UTC, so some keywords were checked the next day</span>",
    );
  });
});
