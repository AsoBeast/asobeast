import { describe, expect, it } from "vitest";
import {
  momentLabels,
  momentPart,
  phraseText,
  type MomentForm,
} from "./moment-phrase";

const T1 = "2026-07-11T03:00:00.000Z";
const T2 = "2026-07-10T11:00:00.000Z";

describe("momentLabels", () => {
  it.each<
    [string, string, string, MomentForm, string, string | null, string | null]
  >([
    [
      "a Los Angeles evening",
      T1,
      "America/Los_Angeles",
      "moment",
      "Jul 10, 2026, 8:00 PM UTC-7",
      "Jul 10, 2026, 8:00 PM UTC-7 (Jul 11, 2026, 3:00 AM UTC)",
      "Jul 10, 2026, 8:00 PM UTC-7 (Jul 11, 2026, 3:00 AM UTC)",
    ],
    [
      "the next day in Kiritimati",
      T2,
      "Pacific/Kiritimati",
      "date",
      "Jul 11, 2026",
      "Jul 11, 2026, 1:00 AM UTC+14 (Jul 10, 2026, 11:00 AM UTC)",
      "Jul 11, 2026 (Jul 10, 2026, 11:00 AM UTC)",
    ],
    [
      "a UTC moment",
      T1,
      "UTC",
      "moment",
      "Jul 11, 2026, 3:00 AM UTC",
      null,
      null,
    ],
    ["a UTC date", T1, "UTC", "date", "Jul 11, 2026", null, null],
    [
      "a UTC clock",
      T1,
      "UTC",
      "clock",
      "3:00 AM",
      "Jul 11, 2026, 3:00 AM UTC",
      "Jul 11, 2026, 3:00 AM UTC",
    ],
    [
      "London in winter",
      "2026-01-15T12:00:00.000Z",
      "Europe/London",
      "moment",
      "Jan 15, 2026, 12:00 PM UTC",
      null,
      null,
    ],
    [
      "London in summer",
      "2026-07-15T12:00:00.000Z",
      "Europe/London",
      "moment",
      "Jul 15, 2026, 1:00 PM UTC+1",
      "Jul 15, 2026, 1:00 PM UTC+1 (Jul 15, 2026, 12:00 PM UTC)",
      "Jul 15, 2026, 1:00 PM UTC+1 (Jul 15, 2026, 12:00 PM UTC)",
    ],
    [
      "a Kathmandu day and month",
      "2026-07-10T20:00:00.000Z",
      "Asia/Kathmandu",
      "dayMonth",
      "Jul 11",
      "Jul 11, 2026, 1:45 AM UTC+5:45 (Jul 10, 2026, 8:00 PM UTC)",
      "Jul 11 (Jul 10, 2026, 8:00 PM UTC)",
    ],
    ["an unreadable time", "", "America/Los_Angeles", "date", "—", null, null],
  ])("labels %s", (_case, value, zone, form, shown, title, spoken) => {
    expect(momentLabels(value, zone, form, "12h")).toEqual({
      shown,
      title,
      spoken,
    });
  });
});

describe("momentLabels on a 24 hour clock", () => {
  const LA = "America/Los_Angeles";
  const T = "2026-07-11T03:05:00.000Z";

  it("words the local and the UTC halves on the same clock", () => {
    expect(momentLabels(T, LA, "moment", "24h")).toEqual({
      shown: "Jul 10, 2026, 20:05 UTC-7",
      title: "Jul 10, 2026, 20:05 UTC-7 (Jul 11, 2026, 03:05 UTC)",
      spoken: "Jul 10, 2026, 20:05 UTC-7 (Jul 11, 2026, 03:05 UTC)",
    });
  });

  it("titles a UTC clock with its full moment", () => {
    expect(momentLabels(T, "UTC", "clock", "24h").title).toBe(
      "Jul 11, 2026, 03:05 UTC",
    );
  });

  it("words a clock part in a phrase", () => {
    expect(phraseText(["Started ", momentPart(T, "clock")], LA, "24h")).toBe(
      "Started 20:05",
    );
  });
});

describe("phraseText", () => {
  it("words each moment in the zone and keeps the words between", () => {
    expect(
      phraseText(
        ["Started ", momentPart(T1), "."],
        "America/Los_Angeles",
        "12h",
      ),
    ).toBe("Started Jul 10, 2026, 8:00 PM UTC-7.");
  });

  it("words a date part as the day in the zone", () => {
    expect(
      phraseText(
        ["Since ", momentPart(T2, "date")],
        "Pacific/Kiritimati",
        "12h",
      ),
    ).toBe("Since Jul 11, 2026");
  });

  it("words an unreadable part as a dash", () => {
    expect(phraseText(["Captured ", momentPart("")], "UTC", "12h")).toBe(
      "Captured —",
    );
  });
});
