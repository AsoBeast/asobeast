import { describe, expect, it } from "vitest";
import { chartImageFilename, slugPart } from "./filename";

describe("slugPart", () => {
  it.each([
    ["Focus Timer: Pomodoro", "focus-timer-pomodoro"],
    ["  Café Ünïcode  ", "cafe-unicode"],
    ["a/b\\c:d*e", "a-b-c-d-e"],
    ["---x---", "x"],
    ["タイマー", "タイマー"],
    ["ダイエット", "ダイエット"],
    ["Таймер Фокус", "таймер-фокус"],
    ["हिंदी", "हिंदी"],
    ["集".repeat(45), "集".repeat(40)],
    ["𠮷".repeat(45), "𠮷".repeat(40)],
    ["", ""],
    ["a".repeat(60), "a".repeat(40)],
    [`${"a".repeat(39)} b`, "a".repeat(39)],
  ])("turns %j into %j", (value, expected) => {
    expect(slugPart(value)).toBe(expected);
  });
});

describe("chartImageFilename", () => {
  const base = {
    appName: "Focus Timer",
    appId: "app-1",
    from: "2026-09-28",
    to: "2026-10-28",
  };

  it("names the rankings chart after the app and the plotted days", () => {
    expect(chartImageFilename({ ...base, chart: "rankings" })).toBe(
      "asobeast-rankings-focus-timer-2026-09-28-2026-10-28.png",
    );
  });

  it("names the opportunity map after the app without a keyword", () => {
    expect(chartImageFilename({ ...base, chart: "opportunity-map" })).toBe(
      "asobeast-opportunity-map-focus-timer-2026-09-28-2026-10-28.png",
    );
  });

  it("adds the keyword of a position history", () => {
    expect(
      chartImageFilename({
        ...base,
        chart: "position-history",
        keyword: "Pomodoro Timer!",
      }),
    ).toBe(
      "asobeast-position-history-focus-timer-pomodoro-timer-2026-09-28-2026-10-28.png",
    );
  });

  it("keeps an app name without latin letters", () => {
    expect(
      chartImageFilename({
        ...base,
        appName: "集中タイマー",
        chart: "rankings",
      }),
    ).toBe("asobeast-rankings-集中タイマー-2026-09-28-2026-10-28.png");
  });

  it("falls back to the app id when the name has no letter or digit", () => {
    expect(
      chartImageFilename({ ...base, appName: "★ ☆", chart: "rankings" }),
    ).toBe("asobeast-rankings-app-1-2026-09-28-2026-10-28.png");
  });

  it("falls back to the app id when the app has no name", () => {
    expect(
      chartImageFilename({ ...base, appName: null, chart: "rankings" }),
    ).toBe("asobeast-rankings-app-1-2026-09-28-2026-10-28.png");
  });

  it("keeps a keyword without latin letters", () => {
    expect(
      chartImageFilename({
        ...base,
        chart: "position-history",
        keyword: "таймер фокус",
      }),
    ).toBe(
      "asobeast-position-history-focus-timer-таймер-фокус-2026-09-28-2026-10-28.png",
    );
  });

  it("names a share card by its chart and size", () => {
    expect(
      chartImageFilename({ ...base, chart: "rankings-card", size: "square" }),
    ).toBe(
      "asobeast-rankings-card-focus-timer-2026-09-28-2026-10-28-square.png",
    );
  });

  it("names a keyword card by its keyword and size", () => {
    expect(
      chartImageFilename({
        ...base,
        chart: "position-card",
        keyword: "Pomodoro Timer!",
        size: "portrait",
      }),
    ).toBe(
      "asobeast-position-card-focus-timer-pomodoro-timer-2026-09-28-2026-10-28-portrait.png",
    );
  });
});
