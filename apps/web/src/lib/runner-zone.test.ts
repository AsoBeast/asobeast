import { describe, expect, it } from "vitest";

describe("the unit test runner", () => {
  it("runs in Los Angeles time, so a formatter that reads the host zone fails", () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(480);
    expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(420);
  });
});
