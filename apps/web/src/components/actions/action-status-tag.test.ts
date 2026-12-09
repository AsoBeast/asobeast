import { describe, expect, it } from "vitest";
import { actionStatusTag } from "./action-status-tag";
import { actionItem } from "./action-test-item";

const healthy = { degraded: false } as const;

describe("actionStatusTag", () => {
  it("names a snooze with its wake date", () => {
    expect(
      actionStatusTag(
        actionItem({
          ...healthy,
          status: "SNOOZED",
          snoozedUntil: "2026-08-15T00:00:00.000Z",
        }),
        "UTC",
      ),
    ).toEqual({ label: "Snoozed until Aug 15, 2026", tone: "neutral" });
  });

  it.each([
    ["America/Los_Angeles", "Snoozed until Jul 10, 2026"],
    ["Pacific/Kiritimati", "Snoozed until Jul 11, 2026"],
    ["UTC", "Snoozed until Jul 11, 2026"],
  ])("names the wake day as the viewer in %s reads it", (zone, label) => {
    expect(
      actionStatusTag(
        actionItem({
          ...healthy,
          status: "SNOOZED",
          snoozedUntil: "2026-07-11T00:30:00.000Z",
        }),
        zone,
      )?.label,
    ).toBe(label);
  });

  it("tells verifying, still detected and confirmed apart for a done action", () => {
    const done = {
      ...healthy,
      status: "DONE",
      closedAt: "2026-07-29T08:00:00.000Z",
    } as const;

    expect(
      actionStatusTag(
        actionItem({ ...done, lastSeenAt: "2026-07-28T03:00:00.000Z" }),
        "UTC",
      )?.label,
    ).toBe("Verifying");
    expect(
      actionStatusTag(
        actionItem({ ...done, lastSeenAt: "2026-07-30T03:00:00.000Z" }),
        "UTC",
      )?.label,
    ).toBe("Still detected");
    expect(
      actionStatusTag(
        actionItem({ ...done, verifiedAt: "2026-07-30T03:00:00.000Z" }),
        "UTC",
      ),
    ).toEqual({ label: "Confirmed fixed", tone: "success" });
  });

  it("counts reopenings, and says when a rule stopped on its own", () => {
    expect(
      actionStatusTag(actionItem({ ...healthy, reopenCount: 2 }), "UTC")?.label,
    ).toBe("Reopened 2×");
    expect(
      actionStatusTag(actionItem({ ...healthy, status: "RESOLVED" }), "UTC")
        ?.label,
    ).toBe("Resolved on its own");
    expect(actionStatusTag(actionItem(healthy), "UTC")).toBeNull();
  });

  it("flags evidence that can no longer be read", () => {
    expect(actionStatusTag(actionItem(), "UTC")?.label).toBe(
      "Evidence unavailable",
    );
  });
});
