import { isValidTimeZone } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { TIME_ZONES } from "./time-zones";

describe("TIME_ZONES", () => {
  it("holds only zones this engine reads", () => {
    expect(TIME_ZONES.filter((zone) => !isValidTimeZone(zone))).toEqual([]);
  });

  it("is sorted and unique", () => {
    expect([...new Set(TIME_ZONES)].sort()).toEqual(TIME_ZONES);
  });

  it("leaves UTC to its own option", () => {
    expect(TIME_ZONES).not.toContain("UTC");
  });

  it.each([
    "Europe/Warsaw",
    "America/Los_Angeles",
    "Asia/Kathmandu",
    "Asia/Kolkata",
    "Pacific/Kiritimati",
  ])("lists %s", (zone) => {
    expect(TIME_ZONES).toContain(zone);
  });

  it.each(["Asia/Calcutta", "Asia/Katmandu", "Europe/Kiev"])(
    "lists the current spelling in place of %s",
    (zone) => {
      expect(TIME_ZONES).not.toContain(zone);
    },
  );
});
