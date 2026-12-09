import { describe, expect, it } from "vitest";
import { actionStatusTag } from "./action-status-tag";
import { actionItem } from "./action-test-item";

const healthy = { degraded: false } as const;
const NOW = new Date("2026-07-01T00:00:00.000Z");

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
        NOW,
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
        NOW,
      )?.label,
    ).toBe(label);
  });

  it.each([
    [
      "says a snooze whose day passed wakes at the next daily run",
      "2026-06-30T00:00:00.000Z",
    ],
    ["treats the wake instant itself as passed", "2026-07-01T00:00:00.000Z"],
  ])("%s", (_name, snoozedUntil) => {
    expect(
      actionStatusTag(
        actionItem({ ...healthy, status: "SNOOZED", snoozedUntil }),
        "UTC",
        NOW,
      ),
    ).toEqual({ label: "Wakes at the next daily run", tone: "neutral" });
  });

  it("keeps the date for a snooze that has not come", () => {
    expect(
      actionStatusTag(
        actionItem({
          ...healthy,
          status: "SNOOZED",
          snoozedUntil: "2026-07-01T00:00:01.000Z",
        }),
        "UTC",
        NOW,
      )?.label,
    ).toBe("Snoozed until Jul 1, 2026");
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
        NOW,
      )?.label,
    ).toBe("Verifying");
    expect(
      actionStatusTag(
        actionItem({ ...done, lastSeenAt: "2026-07-30T03:00:00.000Z" }),
        "UTC",
        NOW,
      )?.label,
    ).toBe("Still detected");
    expect(
      actionStatusTag(
        actionItem({ ...done, verifiedAt: "2026-07-30T03:00:00.000Z" }),
        "UTC",
        NOW,
      ),
    ).toEqual({ label: "Confirmed fixed", tone: "success" });
  });

  it("counts reopenings, and says when a rule stopped on its own", () => {
    expect(
      actionStatusTag(actionItem({ ...healthy, reopenCount: 2 }), "UTC", NOW)
        ?.label,
    ).toBe("Reopened 2×");
    expect(
      actionStatusTag(
        actionItem({ ...healthy, status: "RESOLVED" }),
        "UTC",
        NOW,
      )?.label,
    ).toBe("Resolved on its own");
    expect(actionStatusTag(actionItem(healthy), "UTC", NOW)).toBeNull();
  });

  it("flags evidence that can no longer be read", () => {
    expect(actionStatusTag(actionItem(), "UTC", NOW)?.label).toBe(
      "Evidence unavailable",
    );
  });
});
