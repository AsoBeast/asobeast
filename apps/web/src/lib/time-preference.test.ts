import type { AuthUser } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  chosenZone,
  effectiveClock,
  effectiveZone,
  NO_TIME_PREFERENCE,
  timePreferenceOf,
} from "./time-preference";

const AUTH_USER: AuthUser = {
  id: "u1",
  email: "owner@example.com",
  emailVerified: true,
  name: "Owner",
  role: "owner",
  plan: "pro",
  trialEndsAt: null,
  planExpiresAt: null,
  entitled: true,
  platformOperator: false,
};

describe("chosenZone", () => {
  it("names the zone the account stored, even one this engine cannot read", () => {
    expect(chosenZone({ ...AUTH_USER, timeZone: "Mars/Olympus" }, null)).toBe(
      "Mars/Olympus",
    );
    expect(chosenZone({ ...AUTH_USER, timeZone: "Asia/Calcutta" }, null)).toBe(
      "Asia/Calcutta",
    );
  });

  it("answers no choice for an account that stored none", () => {
    expect(chosenZone({ ...AUTH_USER, timeZone: null }, "UTC")).toBeNull();
    expect(chosenZone({ ...AUTH_USER }, "UTC")).toBeNull();
  });

  it("keeps the preference the page started with until the account is read", () => {
    expect(chosenZone(undefined, "Europe/Warsaw")).toBe("Europe/Warsaw");
    expect(chosenZone(undefined, null)).toBeNull();
  });
});

describe("effectiveZone", () => {
  it.each([
    ["Europe/Warsaw", "America/Los_Angeles", "Europe/Warsaw"],
    ["UTC", "Pacific/Kiritimati", "UTC"],
    [null, "America/Los_Angeles", "America/Los_Angeles"],
    ["Mars/Olympus", "America/Los_Angeles", "America/Los_Angeles"],
    [undefined, "UTC", "UTC"],
  ])("answers %s over %s as %s", (preferred, browser, expected) => {
    expect(effectiveZone(preferred, browser)).toBe(expected);
  });
});

describe("effectiveClock", () => {
  it("answers the stored clock over the browser's", () => {
    expect(effectiveClock("24h", "12h")).toBe("24h");
    expect(effectiveClock("12h", "24h")).toBe("12h");
  });

  it("answers the browser's clock when none is stored", () => {
    expect(effectiveClock(null, "24h")).toBe("24h");
    expect(effectiveClock(undefined, "12h")).toBe("12h");
  });
});

describe("timePreferenceOf", () => {
  it("answers no preference without a person", () => {
    expect(timePreferenceOf(null)).toEqual(NO_TIME_PREFERENCE);
    expect(timePreferenceOf(undefined)).toEqual(NO_TIME_PREFERENCE);
  });

  it("answers null for fields an older API did not send", () => {
    expect(timePreferenceOf({ ...AUTH_USER })).toEqual({
      timeZone: null,
      clockFormat: null,
    });
  });

  it("answers the stored zone and clock", () => {
    expect(
      timePreferenceOf({
        ...AUTH_USER,
        timeZone: "Europe/Warsaw",
        clockFormat: "24h",
      }),
    ).toEqual({ timeZone: "Europe/Warsaw", clockFormat: "24h" });
  });

  it("drops a zone or clock this engine cannot read", () => {
    expect(
      timePreferenceOf({
        ...AUTH_USER,
        timeZone: "Mars/Olympus",
        clockFormat: "h23" as never,
      }),
    ).toEqual(NO_TIME_PREFERENCE);
  });
});
