import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_TIMER_MS, momentPassed, watchMoment } from "./use-moment-passed";

const NOW = Date.parse("2026-07-01T00:00:00.000Z");

describe("momentPassed", () => {
  it.each([
    ["an earlier instant", "2026-06-30T00:00:00.000Z", true],
    ["the instant itself", "2026-07-01T00:00:00.000Z", true],
    ["a later instant", "2026-07-01T00:00:01.000Z", false],
    ["no instant", null, false],
    ["an unreadable instant", "soon", false],
  ])("reads %s", (_name, instant, passed) => {
    expect(momentPassed(instant, NOW)).toBe(passed);
  });
});

describe("watchMoment", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells once the instant passes", () => {
    const notify = vi.fn();
    watchMoment("2026-07-01T00:00:05.000Z", notify);

    vi.advanceTimersByTime(4_999);
    expect(notify).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("waits past the longest timer the browser keeps", () => {
    const notify = vi.fn();
    const at = new Date(NOW + MAX_TIMER_MS + 1_000).toISOString();
    watchMoment(at, notify);

    vi.advanceTimersByTime(MAX_TIMER_MS);
    expect(notify).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("stops waiting once unsubscribed", () => {
    const notify = vi.fn();
    const stop = watchMoment("2026-07-01T00:00:05.000Z", notify);

    stop();
    vi.advanceTimersByTime(10_000);
    expect(notify).not.toHaveBeenCalled();
  });

  it("waits for nothing without a future instant", () => {
    const notify = vi.fn();
    watchMoment(null, notify);
    watchMoment("2026-06-30T00:00:00.000Z", notify);

    vi.advanceTimersByTime(MAX_TIMER_MS);
    expect(notify).not.toHaveBeenCalled();
  });
});
