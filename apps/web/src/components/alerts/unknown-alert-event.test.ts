import type { AlertEventItem, AlertFeedEvent } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { eventLabel } from "@/components/settings/alert-event-copy";
import { alertEventHref } from "./alert-event-href";
import { alertEventIcon } from "./alert-event-icons";
import { searchEvents } from "./alert-feed-view";

const NEWER = "future.event" as AlertFeedEvent;

describe("an alert kind this page does not know", () => {
  it("has a label, an icon and no link, and can be searched", () => {
    const item = {
      payload: { event: NEWER, app: { id: "app-1" } },
      primaryAppId: "app-1",
      event: NEWER,
      sentence: "Something new happened",
      appName: null,
      country: null,
    } as unknown as AlertEventItem;

    expect(eventLabel(NEWER)).toBe("Alert");
    expect(alertEventIcon(NEWER).tone).toBe("neutral");
    expect(alertEventHref(item)).toBeNull();
    expect(searchEvents([item], "something")).toEqual([item]);
  });

  it("leaves the known kinds as they are", () => {
    expect(eventLabel("rank.dropped")).not.toBe("Alert");
    expect(alertEventIcon("rank.dropped").tone).toBe("down");
  });
});
