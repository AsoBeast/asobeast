import { describe, expect, it, vi } from "vitest";
import {
  formatCategoryPosition,
  formatCompact,
  formatCountry,
  formatDay,
  formatMoment,
  formatMomentClock,
  formatZoneOffset,
  formatMomentDate,
  formatMomentDayMonth,
  momentDay,
  zoneDayStart,
  formatUtcDateTime,
  formatUtcClock,
  formatUtcMomentDate,
  formatDayMonth,
  NO_DAY,
  NO_TIME,
  formatMonth,
  formatMeasure,
  formatMeasureFixed,
  formatMeasurePair,
  roundAsShown,
  formatNumber,
  formatPrice,
  formatUsd,
  formatRating,
  formatRelativeTime,
  formatList,
  pluralize,
  storeLabel,
} from "./format";

describe("formatNumber", () => {
  it("groups thousands", () => {
    expect(formatNumber(1234567)).toBe("1,234,567");
  });

  it("renders zero", () => {
    expect(formatNumber(0)).toBe("0");
  });

  it("keeps the precision a caller passes", () => {
    expect(formatNumber(0.25)).toBe("0.25");
  });
});

describe("formatMeasure", () => {
  it.each([
    [45.43165338804846, "45.4"],
    [60.24, "60.2"],
    [62, "62"],
    [1234.56, "1,234.6"],
  ])("renders %s as %s", (value, expected) => {
    expect(formatMeasure(value)).toBe(expected);
  });
});

describe("formatMeasureFixed", () => {
  it.each([
    [20, "20.0"],
    [20.04, "20.0"],
    [0.6, "0.6"],
    [-3, "-3.0"],
    [-0.04, "0.0"],
    [1234.56, "1,234.6"],
  ])("renders %s as %s", (value, expected) => {
    expect(formatMeasureFixed(value)).toBe(expected);
  });
});

describe("formatMeasurePair", () => {
  it.each([
    [412, 486, ["412", "486"]],
    [412, 486.5, ["412.0", "486.5"]],
    [412.04, 486, ["412", "486"]],
    [3.96, 4, ["4", "4"]],
    [1200.25, 980, ["1,200.3", "980.0"]],
  ] as const)("writes %s and %s with one precision", (before, after, pair) => {
    expect(formatMeasurePair(before, after)).toEqual(pair);
  });
});

describe("roundAsShown", () => {
  it.each([
    [1.15, 1, 1.2],
    [-1.15, 1, -1.2],
    [2.55, 1, 2.6],
    [-0.04, 1, -0],
    [1234.56, 1, 1234.6],
    [7.5, 0, 8],
  ])("rounds %s to %s digits as %s", (value, digits, rounded) => {
    expect(roundAsShown(value, digits)).toBe(rounded);
  });

  it("agrees with the fixed formatter", () => {
    for (const value of [1.15, -1.15, 2.55, -2.55, 0.15, -0.05, 20.04]) {
      expect(roundAsShown(value, 1).toFixed(1)).toBe(
        formatMeasureFixed(value).replace(",", ""),
      );
    }
  });
});

describe("formatCompact", () => {
  it.each([
    [999, "999"],
    [1500, "1.5K"],
    [1000000, "1M"],
  ])("renders %s as %s", (value, expected) => {
    expect(formatCompact(value)).toBe(expected);
  });
});

describe("formatRating", () => {
  it.each([
    [4.5, "4.5"],
    [4, "4.0"],
    [0, "0.0"],
  ])("renders %s with one decimal", (value, expected) => {
    expect(formatRating(value)).toBe(expected);
  });
});

describe("formatPrice", () => {
  it("renders a zero price as free in any currency", () => {
    expect(formatPrice(0)).toBe("Free");
    expect(formatPrice(0, "EUR")).toBe("Free");
  });

  it.each([
    [4.99, "USD", "$4.99"],
    [4.99, "EUR", "€4.99"],
    [4.99, "GBP", "£4.99"],
    [500, "JPY", "¥500"],
    [5000, "KRW", "₩5,000"],
    [4.99, "PLN", "PLN 4.99"],
    [4.99, "AED", "AED 4.99"],
    [1234.5, "USD", "$1,234.50"],
    [1490, "HUF", "HUF\u00a01,490"],
    [15000, "IDR", "IDR\u00a015,000"],
    [1490, "RSD", "RSD\u00a01,490"],
    [4.99, "KWD", "KWD\u00a04.990"],
  ])("renders %s in %s as %s", (value, currency, expected) => {
    expect(formatPrice(value, currency)).toBe(expected);
  });

  it.each([undefined, null, "", "euro", "eur", "E1R"])(
    "prints the bare number when the currency is %j",
    (currency) => {
      expect(formatPrice(4.99, currency)).toBe("4.99");
      expect(formatPrice(1234.5, currency)).toBe("1,234.50");
    },
  );
});

describe("formatUsd", () => {
  it("always writes dollars", () => {
    expect(formatUsd(12.5)).toBe("$12.50");
  });
});

describe("formatDay", () => {
  it.each([
    ["2026-01-01", "Jan 1, 2026"],
    ["2026-12-31", "Dec 31, 2026"],
  ])("renders the utc date %s as %s", (value, expected) => {
    expect(formatDay(value)).toBe(expected);
  });

  it("renders a placeholder for a missing date", () => {
    expect(formatDay(null)).toBe("—");
  });

  it("renders a placeholder for an empty date", () => {
    expect(formatDay("")).toBe("—");
  });

  it("keeps a day on its date in a runner west of UTC", () => {
    expect(formatDay("2026-07-04")).toBe("Jul 4, 2026");
    expect(formatDayMonth("2026-01-01")).toBe("Jan 1");
  });

  it.each([
    "2026-07-04T23:30:00.000Z",
    "2026-02-30",
    "2026-7-4",
    "2026-07",
    "soon",
  ])("shows a dash for %s, which is not a utc day", (value) => {
    expect(formatDay(value)).toBe("—");
    expect(formatDayMonth(value)).toBe("—");
  });
});

describe("formatUtcMomentDate", () => {
  it("names the utc day of an instant in a runner west of UTC", () => {
    expect(formatUtcMomentDate("2026-07-04T23:30:00.000Z")).toBe("Jul 4, 2026");
  });

  it("shows a dash for a missing instant", () => {
    expect(formatUtcMomentDate(null)).toBe("—");
  });
});

describe("formatMoment", () => {
  const LA = "America/Los_Angeles";
  const variant = (zone: string, mask: number): string =>
    [...zone]
      .map((letter, index) =>
        (mask >> index) & 1 ? letter.toUpperCase() : letter.toLowerCase(),
      )
      .join("");

  it.each([
    ["2026-07-04T13:45:00.000Z", "UTC", "Jul 4, 2026, 1:45 PM UTC"],
    ["2026-07-04T13:45:00.000Z", "Europe/Warsaw", "Jul 4, 2026, 3:45 PM UTC+2"],
    [
      "2026-01-15T13:45:00.000Z",
      "Europe/Warsaw",
      "Jan 15, 2026, 2:45 PM UTC+1",
    ],
    ["2026-07-31T03:00:00.000Z", LA, "Jul 30, 2026, 8:00 PM UTC-7"],
    ["2026-01-15T13:45:00.000Z", LA, "Jan 15, 2026, 5:45 AM UTC-8"],
    [
      "2026-07-04T13:45:00.000Z",
      "Asia/Kolkata",
      "Jul 4, 2026, 7:15 PM UTC+5:30",
    ],
    [
      "2026-07-04T13:45:00.000Z",
      "Asia/Kathmandu",
      "Jul 4, 2026, 7:30 PM UTC+5:45",
    ],
    [
      "2026-07-04T13:45:00.000Z",
      "America/St_Johns",
      "Jul 4, 2026, 11:15 AM UTC-2:30",
    ],
    [
      "2026-07-04T13:45:00.000Z",
      "Pacific/Kiritimati",
      "Jul 5, 2026, 3:45 AM UTC+14",
    ],
    ["2026-07-31T03:00:00.000Z", "Asia/Tokyo", "Jul 31, 2026, 12:00 PM UTC+9"],
    ["2026-07-04T07:00:00.000Z", LA, "Jul 4, 2026, 12:00 AM UTC-7"],
  ])("writes %s in %s as %s", (value, zone, expected) => {
    expect(formatMoment(value, zone, "12h")).toBe(expected);
  });

  it("computes the offset of every instant on its own", () => {
    expect(formatMoment("2026-03-08T09:59:00.000Z", LA, "12h")).toBe(
      "Mar 8, 2026, 1:59 AM UTC-8",
    );
    expect(formatMoment("2026-03-08T10:00:00.000Z", LA, "12h")).toBe(
      "Mar 8, 2026, 3:00 AM UTC-7",
    );
  });

  it("tells the repeated hour apart by its offset", () => {
    expect(formatMoment("2026-11-01T08:30:00.000Z", LA, "12h")).toBe(
      "Nov 1, 2026, 1:30 AM UTC-7",
    );
    expect(formatMoment("2026-11-01T09:30:00.000Z", LA, "12h")).toBe(
      "Nov 1, 2026, 1:30 AM UTC-8",
    );
  });

  it("drops the seconds before it works out the offset", () => {
    expect(
      formatMoment("2026-07-04T13:45:59.999Z", "Europe/Warsaw", "12h"),
    ).toBe("Jul 4, 2026, 3:45 PM UTC+2");
  });

  it("falls back to UTC for a zone the engine does not know", () => {
    expect(
      formatMoment("2026-07-04T13:45:00.000Z", "Mars/Olympus", "12h"),
    ).toBe("Jul 4, 2026, 1:45 PM UTC");
  });

  it("formats every spelling of a zone the engine accepts", () => {
    for (let mask = 0; mask < 300; mask += 1) {
      expect(
        formatMoment(
          "2026-07-04T13:45:00.000Z",
          variant("Europe/Warsaw", mask),
          "12h",
        ),
      ).toBe("Jul 4, 2026, 3:45 PM UTC+2");
    }
  });

  it("shows a dash for an instant that does not exist", () => {
    expect(formatMoment("not a date", "UTC", "12h")).toBe(NO_TIME);
  });

  it.each(["Europe/Warsaw", LA])(
    "never words the zone or joins the date and time with at in %s",
    (zone) => {
      const moment = formatMoment("2026-10-06T03:00:00.000Z", zone, "12h");
      expect(moment).toMatch(
        /^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} (AM|PM) UTC([+-]\d{1,2}(:\d{2})?)?$/,
      );
      expect(moment).not.toContain(" at ");
      expect(moment).not.toContain("GMT");
    },
  );
});

describe("formatMomentClock", () => {
  it.each([
    ["2026-07-04T04:00:00.000Z", "America/Los_Angeles", "9:00 PM"],
    ["2026-07-04T04:00:00.000Z", "UTC", "4:00 AM"],
    ["2026-07-04T04:00:00.000Z", "Asia/Kathmandu", "9:45 AM"],
    ["2026-07-04T07:00:00.000Z", "America/Los_Angeles", "12:00 AM"],
  ])("writes %s in %s as %s", (value, zone, expected) => {
    expect(formatMomentClock(value, zone, "12h")).toBe(expected);
  });
});

describe("on a 24 hour clock", () => {
  const LA = "America/Los_Angeles";

  it.each([
    ["2026-07-11T03:05:00.000Z", "UTC", "Jul 11, 2026, 03:05 UTC"],
    ["2026-07-11T03:05:00.000Z", LA, "Jul 10, 2026, 20:05 UTC-7"],
    ["2026-07-11T00:05:00.000Z", "UTC", "Jul 11, 2026, 00:05 UTC"],
    ["2026-07-11T12:00:00.000Z", "UTC", "Jul 11, 2026, 12:00 UTC"],
    [
      "2026-07-11T03:05:00.000Z",
      "Asia/Kathmandu",
      "Jul 11, 2026, 08:50 UTC+5:45",
    ],
  ])("writes %s in %s as %s", (value, zone, expected) => {
    expect(formatMoment(value, zone, "24h")).toBe(expected);
  });

  it("writes the clock alone with two digit hours", () => {
    expect(formatMomentClock("2026-07-11T03:05:00.000Z", LA, "24h")).toBe(
      "20:05",
    );
  });

  it("writes a UTC moment for the admin area on request", () => {
    expect(formatUtcDateTime("2026-07-11T15:30:00.000Z", "24h")).toBe(
      "Jul 11, 2026, 15:30 UTC",
    );
  });

  it("shows a dash for an instant that does not exist", () => {
    expect(formatMoment("not a time", "UTC", "24h")).toBe(NO_TIME);
  });

  it("keeps the admin clock on 12 hours", () => {
    expect(formatUtcClock("2026-07-11T15:30:00.000Z")).toBe("3:30 PM UTC");
  });
});

describe("formatMomentDate", () => {
  it.each([
    ["2026-07-04T00:30:00.000Z", "America/Los_Angeles", "Jul 3, 2026"],
    ["2026-07-04T00:30:00.000Z", "UTC", "Jul 4, 2026"],
    ["2026-07-03T12:00:00.000Z", "Pacific/Kiritimati", "Jul 4, 2026"],
    ["2026-07-03T12:00:00.000Z", "UTC", "Jul 3, 2026"],
    ["2026-07-04T00:30:00.000Z", "Mars/Olympus", "Jul 4, 2026"],
  ])("words %s in %s as %s", (value, zone, expected) => {
    expect(formatMomentDate(value, zone)).toBe(expected);
  });

  it("words the day of the instant in the zone", () => {
    expect(
      formatMomentDate(new Date("2026-11-06T23:30:00.000Z"), "Europe/Warsaw"),
    ).toBe("Nov 7, 2026");
  });

  it("falls back to UTC for a zone the engine does not know", () => {
    expect(
      formatMomentDate(new Date("2026-11-06T23:30:00.000Z"), "Mars/Olympus"),
    ).toBe("Nov 6, 2026");
  });
});

describe("formatMomentDayMonth", () => {
  it.each([
    ["2026-07-11T00:30:00.000Z", "America/Los_Angeles", "Jul 10"],
    ["2026-07-11T00:30:00.000Z", "UTC", "Jul 11"],
    ["2026-12-31T12:00:00.000Z", "Pacific/Kiritimati", "Jan 1"],
    ["2026-12-31T12:00:00.000Z", "UTC", "Dec 31"],
    ["2026-07-11T00:30:00.000Z", "Mars/Olympus", "Jul 11"],
  ])("words %s in %s as %s", (value, zone, expected) => {
    expect(formatMomentDayMonth(value, zone)).toBe(expected);
  });
});

describe("momentDay", () => {
  it.each([
    ["2026-07-04T04:00:00.000Z", "America/Los_Angeles", "2026-07-03"],
    ["2026-07-04T04:00:00.000Z", "UTC", "2026-07-04"],
    ["2026-07-04T20:00:00.000Z", "Asia/Tokyo", "2026-07-05"],
    ["2026-07-04T04:00:00.000Z", "Mars/Olympus", "2026-07-04"],
  ])("puts %s in %s on %s", (value, zone, expected) => {
    expect(momentDay(value, zone)).toBe(expected);
  });

  it("reads an instant given in milliseconds", () => {
    expect(
      momentDay(Date.parse("2026-07-04T04:00:00.000Z"), "America/Los_Angeles"),
    ).toBe("2026-07-03");
  });
});

describe("zoneDayStart", () => {
  it.each([
    ["2026-12-12", "UTC", "2026-12-12T00:00:00.000Z"],
    ["2026-12-12", "Europe/Warsaw", "2026-12-11T23:00:00.000Z"],
    ["2026-07-12", "Europe/Warsaw", "2026-07-11T22:00:00.000Z"],
    ["2026-12-12", "America/Los_Angeles", "2026-12-12T08:00:00.000Z"],
    ["2026-12-12", "Asia/Kathmandu", "2026-12-11T18:15:00.000Z"],
    ["2026-03-29", "Europe/Warsaw", "2026-03-28T23:00:00.000Z"],
    ["2026-12-12", "Mars/Olympus", "2026-12-12T00:00:00.000Z"],
    ["2026-09-06", "America/Santiago", "2026-09-06T04:00:00.000Z"],
  ])("starts %s in %s at %s", (day, zone, expected) => {
    expect(zoneDayStart(day, zone)).toBe(expected);
  });
});

describe("formatDayMonth", () => {
  it("renders the utc day and month", () => {
    expect(formatDayMonth("2026-01-01")).toBe("Jan 1");
  });
});

describe("formatMonth", () => {
  it("renders the utc month and year of the first day", () => {
    expect(formatMonth("2026-09-01")).toBe("September 2026");
  });
});

describe("formatUtcDateTime", () => {
  it.each([
    ["2026-01-01T00:00:00.000Z", "Jan 1, 2026, 12:00 AM UTC"],
    ["2026-07-04T13:45:00.000Z", "Jul 4, 2026, 1:45 PM UTC"],
    ["2026-07-04T00:05:00.000Z", "Jul 4, 2026, 12:05 AM UTC"],
    ["2026-07-04T12:00:00.000Z", "Jul 4, 2026, 12:00 PM UTC"],
    ["2026-10-06T03:00:00.000Z", "Oct 6, 2026, 3:00 AM UTC"],
    ["2026-12-31T23:59:00.000Z", "Dec 31, 2026, 11:59 PM UTC"],
  ])("renders %s as %s", (value, expected) => {
    expect(formatUtcDateTime(value, "12h")).toBe(expected);
  });

  it("drops the seconds without rounding the minute", () => {
    expect(formatUtcDateTime("2026-07-04T13:45:59.999Z", "12h")).toBe(
      "Jul 4, 2026, 1:45 PM UTC",
    );
  });

  it("shows a dash for an instant that does not exist", () => {
    expect(formatUtcDateTime("not a date", "12h")).toBe(NO_TIME);
  });

  it("never joins the date and the time with at", () => {
    expect(formatUtcDateTime("2026-10-06T03:00:00.000Z", "12h")).not.toContain(
      " at ",
    );
  });
});

describe("formatRelativeTime", () => {
  const now = Date.parse("2026-01-10T12:00:00.000Z");

  it.each([
    ["2026-01-09T12:00:00.000Z", "yesterday"],
    ["2026-01-12T12:00:00.000Z", "in 2 days"],
    ["2026-01-10T09:00:00.000Z", "3 hours ago"],
    ["2026-01-10T11:55:00.000Z", "5 minutes ago"],
    ["2026-01-10T11:59:30.000Z", "30 seconds ago"],
    ["2025-01-10T12:00:00.000Z", "last year"],
  ])("renders %s as %s", (value, expected) => {
    expect(formatRelativeTime(value, now)).toBe(expected);
  });
});

describe("an unreadable time", () => {
  const LA = "America/Los_Angeles";

  it.each(["", "not a time", "2026-13-45T99:00:00Z"])(
    "shows a dash for %j in every moment formatter",
    (value) => {
      expect(formatMoment(value, LA, "12h")).toBe(NO_TIME);
      expect(formatMomentClock(value, LA, "12h")).toBe(NO_TIME);
      expect(formatMomentDate(value, LA)).toBe(NO_TIME);
      expect(formatMomentDayMonth(value, LA)).toBe(NO_TIME);
      expect(formatUtcDateTime(value, "12h")).toBe(NO_TIME);
      expect(formatUtcClock(value)).toBe(NO_TIME);
      expect(momentDay(value, "UTC")).toBe(NO_DAY);
    },
  );

  it("gives no day for a number that is not a time", () => {
    expect(momentDay(Number.NaN, "UTC")).toBe(NO_DAY);
  });

  it("shows a dash in the day and month formatters", () => {
    expect(formatDay("not a time")).toBe(NO_TIME);
    expect(formatDayMonth("not a time")).toBe(NO_TIME);
    expect(formatMonth("not a time")).toBe(NO_TIME);
  });

  it("shows a dash for a relative time", () => {
    expect(formatRelativeTime("not a time", Date.now())).toBe(NO_TIME);
  });

  it("shows a dash for a bad value in a bad zone", () => {
    expect(formatMoment("not a time", "Mars/Olympus", "12h")).toBe(NO_TIME);
  });
});

describe("formatCategoryPosition", () => {
  it.each([
    [1, "1"],
    [200, "200"],
  ])("renders the ranked position %s as %s", (value, expected) => {
    expect(formatCategoryPosition(value)).toBe(expected);
  });

  it("renders an unfound position as out of depth", () => {
    expect(formatCategoryPosition(null)).toBe(">200");
  });

  it.each([[0], [-1]])(
    "never renders the out of range position %s verbatim",
    (value) => {
      expect(formatCategoryPosition(value)).toBe(">200");
    },
  );
});

describe("storeLabel", () => {
  it.each([
    ["APP_STORE", "App Store"],
    ["GOOGLE_PLAY", "Google Play"],
  ] as const)("labels %s as %s", (store, expected) => {
    expect(storeLabel(store)).toBe(expected);
  });
});

describe("formatCountry", () => {
  it.each([
    ["us", "United States"],
    ["gb", "United Kingdom"],
    ["cn", "China"],
    ["hk", "Hong Kong"],
    ["tr", "Türkiye"],
  ])("names the storefront %s", (code, expected) => {
    expect(formatCountry(code)).toBe(expected);
  });

  it("accepts the code in any case", () => {
    expect(formatCountry("CN")).toBe("China");
    expect(formatCountry("Hk")).toBe("Hong Kong");
  });

  it("falls back to the uppercased code for an unknown region", () => {
    expect(formatCountry("xx")).toBe("XX");
  });

  it("falls back to the uppercased code for a malformed code", () => {
    expect(formatCountry("u")).toBe("U");
  });

  it.each([
    ["__proto__", "__PROTO__"],
    ["constructor", "CONSTRUCTOR"],
    ["toString", "TOSTRING"],
  ])("falls back to the uppercased code for %s", (code, expected) => {
    expect(formatCountry(code)).toBe(expected);
  });
});

describe("formatList", () => {
  it("joins words the way a sentence does", () => {
    expect(formatList(["title"])).toBe("title");
    expect(formatList(["title", "subtitle"])).toBe("title and subtitle");
    expect(formatList(["a", "b", "c"])).toBe("a, b, and c");
    expect(formatList([])).toBe("");
  });
});
describe("formatList whatever the engine", () => {
  it("joins a list the same way whatever the engine's list formatter does", async () => {
    const isolated = vi
      .spyOn(Intl.ListFormat.prototype, "format")
      .mockImplementation((values: Iterable<string>) =>
        Array.from(values, (value) => `\u2068${value}\u2069`).join(", "),
      );
    vi.resetModules();
    const fresh = await import("./format");

    const joined = fresh.formatList(["a", "كلمة", "b"]);

    isolated.mockRestore();
    expect(joined).toBe("a, كلمة, and b");
    expect(joined).not.toMatch(/[\u2066-\u2069]/u);
  });
});

describe("pluralize", () => {
  it("uses the singular for exactly one", () => {
    expect(pluralize(1, "app")).toBe("1 app");
  });

  it("uses the plural for zero and many", () => {
    expect(pluralize(0, "keyword")).toBe("0 keywords");
    expect(pluralize(1200, "competitor")).toBe("1,200 competitors");
  });

  it("accepts an irregular plural", () => {
    expect(pluralize(2, "category", "categories")).toBe("2 categories");
  });
});

describe("formatUtcClock", () => {
  it.each([
    ["2026-11-03T23:59:59.000Z", "11:59 PM UTC"],
    ["2026-11-04T00:00:01.000Z", "12:00 AM UTC"],
    ["2026-11-04T12:05:00.000Z", "12:05 PM UTC"],
  ])("writes %s as %s whatever the runner's zone", (value, expected) => {
    expect(formatUtcClock(value)).toBe(expected);
  });
});

describe("formatZoneOffset", () => {
  const JULY = new Date("2026-07-15T12:00:00.000Z");
  const JANUARY = new Date("2026-01-15T12:00:00.000Z");

  it.each([
    ["Asia/Kathmandu", JULY, "UTC+5:45"],
    ["America/Los_Angeles", JANUARY, "UTC-8"],
    ["America/Los_Angeles", JULY, "UTC-7"],
    ["Europe/Warsaw", JULY, "UTC+2"],
    ["UTC", JULY, "UTC"],
    ["Mars/Olympus", JULY, ""],
  ])("words %s at %s as %s", (zone, at, expected) => {
    expect(formatZoneOffset(zone, at)).toBe(expected);
  });
});
