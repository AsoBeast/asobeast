import { describe, expect, it, vi } from "vitest";
import { settledStore } from "./use-page-settled";

function idleQueue() {
  const waiting: (() => void)[] = [];
  return {
    whenIdle: vi.fn((callback: () => void) => {
      waiting.push(callback);
    }),
    goIdle: () => waiting.splice(0).forEach((callback) => callback()),
  };
}

describe("settledStore", () => {
  it("stays unsettled until the browser is idle, then tells every reader once", () => {
    const idle = idleQueue();
    const store = settledStore(idle.whenIdle);
    const first = vi.fn();
    const second = vi.fn();

    store.subscribe(first);
    store.subscribe(second);
    expect(store.settled()).toBe(false);
    expect(idle.whenIdle).toHaveBeenCalledTimes(1);

    idle.goIdle();
    expect(store.settled()).toBe(true);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("does not tell a reader that left before the browser was idle", () => {
    const idle = idleQueue();
    const store = settledStore(idle.whenIdle);
    const left = vi.fn();

    store.subscribe(left)();
    idle.goIdle();

    expect(store.settled()).toBe(true);
    expect(left).not.toHaveBeenCalled();
  });

  it("waits for one idle moment even when every reader left and a new one came", () => {
    const idle = idleQueue();
    const store = settledStore(idle.whenIdle);
    const later = vi.fn();

    store.subscribe(vi.fn())();
    store.subscribe(later);
    idle.goIdle();

    expect(idle.whenIdle).toHaveBeenCalledTimes(1);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("reads settled at once for a reader that comes after", () => {
    const idle = idleQueue();
    const store = settledStore(idle.whenIdle);
    store.subscribe(vi.fn());
    idle.goIdle();
    const after = vi.fn();

    store.subscribe(after)();

    expect(store.settled()).toBe(true);
    expect(idle.whenIdle).toHaveBeenCalledTimes(1);
    expect(after).not.toHaveBeenCalled();
  });
});
