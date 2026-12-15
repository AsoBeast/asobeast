import { describe, expect, it } from "vitest";
import { recentAlertsSince } from "./recent-alerts";

const at = (instant: string) => Date.parse(instant);

describe("recentAlertsSince", () => {
  it("starts at the viewer's midnight six local days before today", () => {
    expect(
      recentAlertsSince(at("2026-12-12T03:00:00.000Z"), "Pacific/Auckland"),
    ).toBe("2026-12-05T11:00:00.000Z");
  });

  it("starts on the viewer's day when it is still the day before in UTC", () => {
    expect(
      recentAlertsSince(at("2026-12-12T05:00:00.000Z"), "America/Los_Angeles"),
    ).toBe("2026-12-05T08:00:00.000Z");
  });

  it("starts at midnight UTC for a viewer in UTC", () => {
    expect(recentAlertsSince(at("2026-12-12T23:59:00.000Z"), "UTC")).toBe(
      "2026-12-06T00:00:00.000Z",
    );
  });

  it("starts at a half hour zone's own midnight", () => {
    expect(
      recentAlertsSince(at("2026-12-12T12:00:00.000Z"), "Asia/Kathmandu"),
    ).toBe("2026-12-05T18:15:00.000Z");
  });

  it("keeps the local midnight across a summer time change", () => {
    expect(
      recentAlertsSince(at("2026-03-31T12:00:00.000Z"), "Europe/Warsaw"),
    ).toBe("2026-03-24T23:00:00.000Z");
  });
});
