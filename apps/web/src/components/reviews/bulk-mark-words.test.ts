import { describe, expect, it } from "vitest";
import { bulkMarkReport } from "./bulk-mark-words";

describe("bulkMarkReport", () => {
  it("counts the reviews the mark changed", () => {
    expect(bulkMarkReport(1, 1)).toEqual({
      level: "success",
      message: "Marked 1 review as replied",
    });
    expect(bulkMarkReport(200, 200).message).toBe(
      "Marked 200 reviews as replied",
    );
  });

  it("says how many of the selected reviews already had a reply", () => {
    expect(bulkMarkReport(3, 5)).toEqual({
      level: "success",
      message: "Marked 3 reviews as replied",
      description: "2 already had a reply",
    });
  });

  it("claims no mark when every selected review already had a reply", () => {
    expect(bulkMarkReport(0, 1)).toEqual({
      level: "info",
      message: "The selected review already has a reply",
    });
    expect(bulkMarkReport(0, 4)).toEqual({
      level: "info",
      message: "All 4 selected reviews already have a reply",
    });
  });
});
