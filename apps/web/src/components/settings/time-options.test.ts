import { afterEach, describe, expect, it, vi } from "vitest";
import { TIME_ZONES } from "@asobeast/shared";
import {
  clockFromSelectValue,
  clockOptions,
  clockSelectValue,
  zoneFilter,
  zoneOptions,
} from "./time-options";

const JULY = new Date("2026-07-15T12:00:00.000Z");

describe("zoneOptions", () => {
  it("starts with Automatic naming the browser's zone, then UTC, then the table", () => {
    const options = zoneOptions(null, "Europe/Warsaw", JULY);

    expect(options[0]).toEqual({
      value: null,
      name: "Automatic",
      offset: "UTC+2",
      keywords: ["Europe/Warsaw", "europe warsaw"],
    });
    expect(options[1]).toMatchObject({ value: "UTC", name: "UTC" });
    expect(options.slice(2).map(({ value }) => value)).toEqual(TIME_ZONES);
  });

  it("words each zone's offset on the given day", () => {
    const kathmandu = zoneOptions(null, "UTC", JULY).find(
      ({ value }) => value === "Asia/Kathmandu",
    );

    expect(kathmandu?.offset).toBe("UTC+5:45");
  });

  it("finds a zone by its words", () => {
    const keywordsOf = (zone: string) =>
      zoneOptions(null, "UTC", JULY).find(({ value }) => value === zone)
        ?.keywords;

    expect(keywordsOf("America/New_York")).toContain("america new york");
    expect(keywordsOf("Asia/Kolkata")).toContain("asia kolkata");
  });

  it("lists a stored spelling the table leaves out right after UTC", () => {
    const options = zoneOptions("Asia/Calcutta", "UTC", JULY);

    expect(options[2]).toMatchObject({
      value: "Asia/Calcutta",
      name: "Asia/Calcutta",
      offset: "UTC+5:30",
    });
  });

  it("lists a stored zone of the table once", () => {
    const options = zoneOptions("Europe/Warsaw", "UTC", JULY);

    expect(
      options.filter(({ value }) => value === "Europe/Warsaw"),
    ).toHaveLength(1);
    expect(options.filter(({ value }) => value === "UTC")).toHaveLength(1);
  });

  it("words no offset for a stored zone this browser cannot read", () => {
    expect(zoneOptions("Mars/Olympus", "UTC", JULY)[2]).toMatchObject({
      value: "Mars/Olympus",
      offset: "",
    });
  });

  describe("in a browser that cannot read a listed zone", () => {
    const UNREAD = "America/Coyhaique";
    const EngineFormat = Intl.DateTimeFormat;

    afterEach(() => {
      vi.restoreAllMocks();
    });

    const withoutUnread = () =>
      vi
        .spyOn(Intl, "DateTimeFormat")
        .mockImplementation(function (locales, options) {
          if (options?.timeZone === UNREAD) {
            throw new RangeError(`Invalid time zone specified: ${UNREAD}`);
          }
          return new EngineFormat(locales, options);
        });

    it("leaves the zone out and keeps every zone it reads", () => {
      withoutUnread();
      const listed = zoneOptions(null, "UTC", JULY)
        .slice(2)
        .map(({ value }) => value);

      expect(listed).not.toContain(UNREAD);
      expect(listed).toEqual(TIME_ZONES.filter((zone) => zone !== UNREAD));
    });

    it("keeps the zone once, right after UTC, when it is the choice", () => {
      withoutUnread();
      const options = zoneOptions(UNREAD, "UTC", JULY);

      expect(options[2]?.value).toBe(UNREAD);
      expect(options.filter(({ value }) => value === UNREAD)).toHaveLength(1);
    });
  });

  it("lists UTC once when it is stored", () => {
    expect(
      zoneOptions("UTC", "UTC", JULY).filter(({ value }) => value === "UTC"),
    ).toHaveLength(1);
  });
});

describe("clockOptions", () => {
  it("names the browser's clock in Automatic", () => {
    expect(clockOptions("24h")[0]).toEqual({
      value: null,
      label: "Automatic (24 hour)",
    });
    expect(clockOptions("12h")[0].label).toBe("Automatic (12 hour)");
  });

  it("offers both clocks after Automatic", () => {
    expect(clockOptions("12h").slice(1)).toEqual([
      { value: "12h", label: "12 hour" },
      { value: "24h", label: "24 hour" },
    ]);
  });
});

describe("the clock select value", () => {
  it("names automatic for no stored clock and the clock otherwise", () => {
    expect(clockSelectValue(null)).toBe("automatic");
    expect(clockSelectValue("24h")).toBe("24h");
    expect(clockSelectValue("12h")).toBe("12h");
  });

  it("reads automatic and anything unknown back as no stored clock", () => {
    expect(clockFromSelectValue("automatic")).toBeNull();
    expect(clockFromSelectValue("h23")).toBeNull();
    expect(clockFromSelectValue("24h")).toBe("24h");
    expect(clockFromSelectValue("12h")).toBe("12h");
  });
});

describe("zoneFilter", () => {
  const match = (name: string, search: string) => {
    const option = zoneOptions(null, "Europe/Warsaw", JULY).find(
      (candidate) => candidate.name === name,
    );
    return zoneFilter(name, search, option?.keywords);
  };

  it("finds a zone by part of its name in any case", () => {
    expect(match("Europe/Warsaw", "warsaw")).toBe(1);
    expect(match("Asia/Kathmandu", "KAT")).toBe(1);
  });

  it("finds a zone by its words", () => {
    expect(match("America/New_York", "new york")).toBe(1);
  });

  it("finds Automatic by the browser's zone", () => {
    expect(match("Automatic", "warsaw")).toBe(1);
  });

  it("leaves out a zone whose letters only appear scattered", () => {
    expect(match("Atlantic/South_Georgia", "atlantis")).toBe(0);
  });

  it("keeps every zone for an empty search", () => {
    expect(match("Europe/Warsaw", "  ")).toBe(1);
  });
});
