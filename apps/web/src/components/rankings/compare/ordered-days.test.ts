import { describe, expect, it } from "vitest";
import { answerableDays, pickFrom, pickTo } from "./ordered-days";

const shown = { from: "2026-11-01", to: "2026-12-01" };

describe("ordered compare days", () => {
  it("keeps the other side as shown when the pick stays in order", () => {
    expect(pickFrom("2026-11-10", shown)).toEqual({
      from: "2026-11-10",
      to: "2026-12-01",
    });
    expect(pickTo("2026-11-20", shown)).toEqual({
      from: "2026-11-01",
      to: "2026-11-20",
    });
  });

  it("moves the other side to a from day picked after the to day", () => {
    expect(pickFrom("2026-12-02", shown)).toEqual({
      from: "2026-12-02",
      to: "2026-12-02",
    });
  });

  it("moves the other side to a to day picked before the from day", () => {
    expect(pickTo("2026-10-30", shown)).toEqual({
      from: "2026-10-30",
      to: "2026-10-30",
    });
  });

  it("accepts the same day on both sides", () => {
    expect(pickTo("2026-11-01", shown)).toEqual({
      from: "2026-11-01",
      to: "2026-11-01",
    });
  });

  it("leaves a missing side missing", () => {
    expect(pickTo("2026-11-20", { from: null, to: "2026-12-01" })).toEqual({
      from: null,
      to: "2026-11-20",
    });
  });
});

describe("answerable compare days", () => {
  const today = "2026-12-02";

  it("keeps days the api can answer", () => {
    expect(answerableDays({}, today)).toEqual({});
    expect(answerableDays({ from: today }, today)).toEqual({ from: today });
    expect(answerableDays({ from: "2025-12-02" }, today)).toEqual({
      from: "2025-12-02",
    });
    expect(
      answerableDays({ from: "2026-01-10", to: "2026-03-01" }, today),
    ).toEqual({ from: "2026-01-10", to: "2026-03-01" });
  });

  it("drops a from day more than a year before the to day", () => {
    expect(answerableDays({ from: "2025-12-01" }, today)).toEqual({});
    expect(
      answerableDays({ from: "2025-03-01", to: "2026-03-02" }, today),
    ).toEqual({ to: "2026-03-02" });
  });

  it("drops a from day after the to day", () => {
    expect(
      answerableDays({ from: "2026-11-20", to: "2026-11-10" }, today),
    ).toEqual({ to: "2026-11-10" });
    expect(answerableDays({ from: "2026-12-03" }, today)).toEqual({});
  });
});
