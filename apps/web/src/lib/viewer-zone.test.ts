import { afterEach, describe, expect, it, vi } from "vitest";
import {
  browserValueStore,
  clockCookie,
  clockCookieToWrite,
  cookieZone,
  readBrowserClock,
  trustedClock,
  trustedZone,
  zoneCookie,
  zoneCookieToWrite,
} from "./viewer-zone";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("trustedZone", () => {
  it("renders UTC for a value it does not trust", () => {
    expect(trustedZone(undefined)).toBe("UTC");
    expect(trustedZone("+0200")).toBe("UTC");
    expect(trustedZone("Mars/Olympus")).toBe("UTC");
    expect(trustedZone("Asia/Tokyo")).toBe("Asia/Tokyo");
  });
});

describe("cookieZone", () => {
  it("reads no zone from a missing or untrusted cookie", () => {
    expect(cookieZone(undefined)).toBeNull();
    expect(cookieZone("Mars/Olympus")).toBeNull();
    expect(cookieZone("Asia/Tokyo")).toBe("Asia/Tokyo");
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

describe("browserValueStore", () => {
  const stubPage = () => {
    const page = { document: new EventTarget(), window: new EventTarget() };
    vi.stubGlobal("document", page.document);
    vi.stubGlobal("window", page.window);
    return page;
  };

  it("reads the browser zone once", () => {
    const read = vi.fn(() => "Europe/Warsaw");
    const store = browserValueStore(read);

    expect(store.snapshot()).toBe("Europe/Warsaw");
    expect(store.snapshot()).toBe("Europe/Warsaw");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("tells every subscriber once when the tab comes back in another zone", () => {
    const page = stubPage();
    const read = vi.fn(() => "Europe/Warsaw");
    const store = browserValueStore(read);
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
    const store = browserValueStore(read);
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
    const store = browserValueStore(read);
    const leave = store.subscribe(vi.fn());
    store.snapshot();
    leave();

    read.mockReturnValue("Asia/Tokyo");
    store.subscribe(vi.fn());

    expect(store.snapshot()).toBe("Asia/Tokyo");
  });
});

describe("trustedClock", () => {
  it.each(["12h", "24h"] as const)("keeps %s", (clock) => {
    expect(trustedClock(clock)).toBe(clock);
  });

  it.each([undefined, "", "h23", "24", "24h; path=/"])(
    "renders a 12 hour clock for %s, which it does not trust",
    (value) => {
      expect(trustedClock(value)).toBe("12h");
    },
  );
});

describe("readBrowserClock", () => {
  const stubHour12 = (hour12: boolean | undefined) => {
    vi.stubGlobal("Intl", {
      ...Intl,
      DateTimeFormat: vi.fn(function () {
        return { resolvedOptions: () => ({ hour12 }) };
      }),
    });
  };

  it("reads a 24 hour clock from a browser that does not use 12 hours", () => {
    stubHour12(false);
    expect(readBrowserClock()).toBe("24h");
  });

  it("reads a 12 hour clock from a browser that uses one", () => {
    stubHour12(true);
    expect(readBrowserClock()).toBe("12h");
  });

  it("reads a 12 hour clock when the browser does not say", () => {
    stubHour12(undefined);
    expect(readBrowserClock()).toBe("12h");
  });
});

describe("clockCookie", () => {
  it("writes the clock the way the zone is written", () => {
    expect(clockCookie("24h")).toBe(
      "asobeast_clock=24h; path=/; max-age=31536000; samesite=lax",
    );
  });
});

describe("clockCookieToWrite", () => {
  it("writes only when the raw cookie differs from the browser", () => {
    expect(clockCookieToWrite("", "24h")).toBe(clockCookie("24h"));
    expect(clockCookieToWrite("a=1; asobeast_clock=24h", "24h")).toBeNull();
    expect(clockCookieToWrite("asobeast_clock=12h", "24h")).toBe(
      clockCookie("24h"),
    );
  });

  it("stops after one write for a refused value", () => {
    expect(clockCookieToWrite("asobeast_clock=h23", "12h")).toBe(
      clockCookie("12h"),
    );
    expect(clockCookieToWrite("asobeast_clock=12h", "12h")).toBeNull();
  });
});
