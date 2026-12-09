import { describe, expect, it, vi } from "vitest";
import { cachedIn } from "./bounded-cache";

describe("cachedIn", () => {
  it("builds a value once and reuses it", () => {
    const cache = new Map<string, { key: string }>();
    const build = vi.fn(() => ({ key: "a" }));

    const first = cachedIn(cache, "a", 3, build);
    const second = cachedIn(cache, "a", 3, build);

    expect(second).toBe(first);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it("never holds more than its limit", () => {
    const cache = new Map<string, string>();

    for (const key of ["a", "b", "c", "d", "e"]) {
      expect(cachedIn(cache, key, 3, () => `built ${key}`)).toBe(
        `built ${key}`,
      );
      expect(cache.size).toBeLessThanOrEqual(3);
    }
  });

  it("builds again after the map was cleared", () => {
    const cache = new Map<string, string>();
    const build = vi.fn((key: string) => key);

    for (const key of ["a", "b", "c", "a"]) {
      cachedIn(cache, key, 2, () => build(key));
    }

    expect(build).toHaveBeenCalledTimes(4);
  });
});
