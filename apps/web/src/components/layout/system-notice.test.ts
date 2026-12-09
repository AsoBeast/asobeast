import { describe, expect, it } from "vitest";
import type {
  StoreHealth,
  StoreHealthReport,
  StoreHealthState,
  WorkspaceDeletionStatus,
  WorkspaceRunStatus,
} from "@asobeast/shared";
import { formatMoment, formatUtcDateTime } from "@/lib/format";
import { phraseText } from "@/lib/moment-phrase";
import { runDelayNotice } from "./run-delay-notice";
import {
  SCRAPER_BREAKAGE_URL,
  systemNotice,
  WORKSPACE_DELETION_HREF,
} from "./system-notice";

const noticeIn = ({
  zone,
  ...input
}: Parameters<typeof systemNotice>[0] & { zone: string }) => {
  const notice = systemNotice(input);
  return (
    notice && { ...notice, detail: phraseText(notice.detail, zone, "12h") }
  );
};

function healthOf(
  states: Partial<Record<StoreHealth["store"], StoreHealthState>>,
): StoreHealthReport {
  const stores = Object.entries(states).map(([store, state]) => ({
    store: store as StoreHealth["store"],
    state: state as StoreHealthState,
    source: "canary" as const,
    since: "2026-08-28T02:00:00.000Z",
    checkedAt: "2026-08-28T08:00:00.000Z",
    detail: null,
  }));
  return {
    stores,
    degraded: stores.some((store) => store.state === "broken"),
  };
}

const DELAYED: WorkspaceRunStatus = {
  state: "delayed",
  startedAt: "2026-08-28T03:00:00.000Z",
  lastCaptureAt: "2026-08-28T04:00:00.000Z",
  tracked: 100,
  captured: 40,
  stores: [
    { store: "APP_STORE", tracked: 50, captured: 50 },
    { store: "GOOGLE_PLAY", tracked: 50, captured: 0 },
  ],
};

const ON_TIME: WorkspaceRunStatus = { ...DELAYED, state: "complete" };

describe("systemNotice", () => {
  it("says a break is on us, that data is untouched, and which store is paused", () => {
    const notice = noticeIn({
      zone: "UTC",
      stores: healthOf({ APP_STORE: "broken", GOOGLE_PLAY: "ok" }),
      run: ON_TIME,
    });

    expect(notice).toEqual({
      variant: "destructive",
      title: "App Store parsing looks broken",
      detail:
        "This is on us, not your setup. Your stored data is untouched and collection resumes on its own once we ship a fix. Until then, collection is paused for App Store.",
      href: SCRAPER_BREAKAGE_URL,
      linkLabel: "What happens next",
    });
  });

  it("lets a break outrank the delayed run it causes", () => {
    const notice = noticeIn({
      zone: "UTC",
      stores: healthOf({ APP_STORE: "broken" }),
      run: DELAYED,
    });

    expect(notice?.variant).toBe("destructive");
    expect(notice?.title).toBe("App Store parsing looks broken");
  });

  it("collapses both stores into one notice naming both", () => {
    const notice = noticeIn({
      zone: "UTC",
      stores: healthOf({ APP_STORE: "broken", GOOGLE_PLAY: "broken" }),
      run: ON_TIME,
    });

    expect(notice?.title).toBe(
      "App Store and Google Play parsing looks broken",
    );
    expect(notice?.detail).toContain("paused for App Store and Google Play");
  });

  it("passes a delayed run through unchanged when every store parses", () => {
    const notice = noticeIn({
      zone: "UTC",
      stores: healthOf({ APP_STORE: "ok", GOOGLE_PLAY: "ok" }),
      run: DELAYED,
    });
    const delay = runDelayNotice(DELAYED);

    expect(notice).toEqual({
      variant: "warning",
      title: delay?.title,
      detail: delay?.detail,
      href: null,
      linkLabel: null,
    });
  });

  it.each(["unreachable", "unknown"] as const)(
    "says nothing about %s, which the user cannot act on",
    (state) => {
      expect(
        noticeIn({
          zone: "UTC",
          stores: healthOf({ APP_STORE: state }),
          run: ON_TIME,
        }),
      ).toBeNull();
    },
  );

  it("says nothing while everything is healthy", () => {
    expect(
      noticeIn({
        zone: "UTC",
        stores: healthOf({ APP_STORE: "ok" }),
        run: ON_TIME,
      }),
    ).toBeNull();
  });

  describe("a scheduled workspace deletion", () => {
    const SCHEDULED: WorkspaceDeletionStatus = {
      scheduled: true,
      requestedAt: "2026-08-28T09:00:00.000Z",
      requestedBy: "owner@example.com",
      dueAt: "2026-09-04T09:00:00.000Z",
      graceDays: 7,
    };

    it("names the earliest erasure and links to cancelling it", () => {
      expect(
        noticeIn({
          zone: "UTC",
          stores: healthOf({ APP_STORE: "ok" }),
          run: ON_TIME,
          deletion: SCHEDULED,
        }),
      ).toEqual({
        variant: "destructive",
        title: "This workspace is scheduled for deletion",
        detail: `Every app, keyword and history in it is erased on or after ${formatUtcDateTime(SCHEDULED.dueAt ?? "", "12h")}. The owner can cancel it until then.`,
        href: WORKSPACE_DELETION_HREF,
        linkLabel: "Cancel deletion",
      });
    });

    it("names the erasure in the viewer's zone", () => {
      expect(
        noticeIn({
          zone: "Asia/Tokyo",
          stores: healthOf({ APP_STORE: "ok" }),
          run: ON_TIME,
          deletion: SCHEDULED,
        })?.detail,
      ).toContain(formatMoment(SCHEDULED.dueAt ?? "", "Asia/Tokyo", "12h"));
    });

    it("outranks a broken store and a delayed run", () => {
      const notice = noticeIn({
        zone: "UTC",
        stores: healthOf({ APP_STORE: "broken" }),
        run: DELAYED,
        deletion: SCHEDULED,
      });

      expect(notice?.title).toBe("This workspace is scheduled for deletion");
    });

    it("changes nothing while deletion is not scheduled", () => {
      const notice = noticeIn({
        zone: "UTC",
        stores: healthOf({ APP_STORE: "broken" }),
        run: ON_TIME,
        deletion: {
          ...SCHEDULED,
          scheduled: false,
          requestedAt: null,
          requestedBy: null,
          dueAt: null,
        },
      });

      expect(notice?.title).toBe("App Store parsing looks broken");
    });

    it("announces nothing it cannot date", () => {
      expect(
        noticeIn({
          zone: "UTC",
          stores: healthOf({ APP_STORE: "ok" }),
          run: ON_TIME,
          deletion: { ...SCHEDULED, dueAt: null },
        }),
      ).toBeNull();
    });
  });

  it("says nothing while either query is still in flight", () => {
    expect(
      noticeIn({ zone: "UTC", stores: undefined, run: undefined }),
    ).toBeNull();
    expect(
      noticeIn({ zone: "UTC", stores: undefined, run: DELAYED })?.variant,
    ).toBe("warning");
    expect(
      noticeIn({
        zone: "UTC",
        stores: healthOf({ APP_STORE: "broken" }),
        run: undefined,
      })?.variant,
    ).toBe("destructive");
  });
});
