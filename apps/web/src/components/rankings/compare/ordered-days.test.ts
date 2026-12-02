import { describe, expect, it } from "vitest";
import { pickFrom, pickTo } from "./ordered-days";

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
