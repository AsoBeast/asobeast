import { describe, expect, it } from "vitest";
import { presetCount, presetOf, STATUS_PRESETS } from "./status-presets";

const byStatus = {
  OPEN: 4,
  SNOOZED: 3,
  DONE: 2,
  DISMISSED: 1,
  RESOLVED: 5,
};

describe("status presets", () => {
  it("lists Snoozed right after To do", () => {
    expect(STATUS_PRESETS.map((preset) => preset.label).slice(0, 2)).toEqual([
      "To do",
      "Snoozed",
    ]);
  });

  it("matches a snoozed-only status to the Snoozed preset", () => {
    expect(presetOf(["SNOOZED"])?.key).toBe("SNOOZED");
  });

  it("keeps open and snoozed together under To do", () => {
    expect(presetOf(["OPEN", "SNOOZED"])?.key).toBe("todo");
  });

  it("counts only snoozed actions for Snoozed and both for To do", () => {
    const snoozed = STATUS_PRESETS.find((preset) => preset.key === "SNOOZED");
    const todo = STATUS_PRESETS.find((preset) => preset.key === "todo");
    expect(snoozed && presetCount(snoozed, byStatus)).toBe(3);
    expect(todo && presetCount(todo, byStatus)).toBe(7);
  });
});
