import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isValidTimeZone,
  trustedZone,
  zoneCookie,
  zoneCookieToWrite,
  zoneStore,
} from "./viewer-zone";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("isValidTimeZone", () => {
  it.each([
    "UTC",
    "Europe/Warsaw",
    "America/Argentina/Buenos_Aires",
    "Asia/Kathmandu",
  ])("accepts %s, a zone a browser reports", (zone) => {
    expect(isValidTimeZone(zone)).toBe(true);
  });

  it.each([
    undefined,
    "",
    "Etc/Unknown",
    "+0200",
    "-07",
    "EST",
    "Mars/Olympus",
    "Europe/Warsaw; path=/",
    `Europe/${"x".repeat(60)}`,
  ])("refuses %s, which is not an IANA zone", (value) => {
    expect(isValidTimeZone(value)).toBe(false);
  });
});

describe("trustedZone", () => {
  it("renders UTC for a value it does not trust", () => {
    expect(trustedZone(undefined)).toBe("UTC");
    expect(trustedZone("+0200")).toBe("UTC");
    expect(trustedZone("Mars/Olympus")).toBe("UTC");
    expect(trustedZone("Asia/Tokyo")).toBe("Asia/Tokyo");
  });
});

describe("zoneCookie", () => {
  it("writes the cookie the way every other preference cookie is written", () => {
    expect(zoneCookie("America/Los_Angeles")).toBe(
      "asobeast_tz=America%2FLos_Angeles; path=/; max-age=31536000; samesite=lax",
    );
  });
});

describe("zoneCookieToWrite", () => {
  it("writes only when the raw cookie differs from the browser", () => {
    expect(zoneCookieToWrite("", "Europe/Warsaw")).toBe(
      zoneCookie("Europe/Warsaw"),
    );
    expect(
      zoneCookieToWrite("a=1; asobeast_tz=Asia%2FTokyo; b=2", "Asia/Tokyo"),
    ).toBeNull();
    expect(zoneCookieToWrite("asobeast_tz=Asia%2FTokyo", "Europe/Warsaw")).toBe(
      zoneCookie("Europe/Warsaw"),
    );
  });

  it("stops after one write for a refused value", () => {
    expect(zoneCookieToWrite("asobeast_tz=%2B0200", "UTC")).toBe(
      zoneCookie("UTC"),
    );
    expect(zoneCookieToWrite("asobeast_tz=UTC", "UTC")).toBeNull();
  });
});

describe("zoneStore", () => {
  const stubPage = () => {
    const page = { document: new EventTarget(), window: new EventTarget() };
    vi.stubGlobal("document", page.document);
    vi.stubGlobal("window", page.window);
    return page;
  };

  it("reads the browser zone once", () => {
    const read = vi.fn(() => "Europe/Warsaw");
    const store = zoneStore(read);

    expect(store.snapshot()).toBe("Europe/Warsaw");
    expect(store.snapshot()).toBe("Europe/Warsaw");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("tells every subscriber once when the tab comes back in another zone", () => {
    const page = stubPage();
    const read = vi.fn(() => "Europe/Warsaw");
    const store = zoneStore(read);
    const first = vi.fn();
    const second = vi.fn();
    store.snapshot();
    store.subscribe(first);
    store.subscribe(second);

    read.mockReturnValue("Asia/Tokyo");
    page.document.dispatchEvent(new Event("visibilitychange"));
    page.window.dispatchEvent(new Event("pageshow"));

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(store.snapshot()).toBe("Asia/Tokyo");
  });

  it("stops listening when the last subscriber leaves", () => {
    const page = stubPage();
    const read = vi.fn(() => "Europe/Warsaw");
    const store = zoneStore(read);
    const leaveFirst = store.subscribe(vi.fn());
    const leaveSecond = store.subscribe(vi.fn());
    store.snapshot();
    read.mockClear();

    leaveFirst();
    leaveSecond();
    page.document.dispatchEvent(new Event("visibilitychange"));

    expect(read).not.toHaveBeenCalled();
  });

  it("reads the zone again when a subscriber returns after all had left", () => {
    stubPage();
    const read = vi.fn(() => "Europe/Warsaw");
    const store = zoneStore(read);
    const leave = store.subscribe(vi.fn());
    store.snapshot();
    leave();

    read.mockReturnValue("Asia/Tokyo");
    store.subscribe(vi.fn());

    expect(store.snapshot()).toBe("Asia/Tokyo");
  });
});
