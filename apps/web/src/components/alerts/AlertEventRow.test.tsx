import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AlertEventItem } from "@asobeast/shared";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { AlertEventRow } from "./AlertEventRow";

const OCCURRED_AT = "2026-07-04T04:00:00.000Z";
const FOCUS_TIMER = {
  id: "app-1",
  name: "Focus Timer",
  iconUrl: null,
  store: "APP_STORE" as const,
  country: "de",
};

const item: AlertEventItem = {
  id: "evt-gain-de",
  event: "rank.improved",
  occurredAt: OCCURRED_AT,
  sentence: 'Focus Timer climbed from #20 to #7 for "pomodoro" in DE',
  appId: FOCUS_TIMER.id,
  appName: FOCUS_TIMER.name,
  iconUrl: null,
  store: "APP_STORE",
  country: "de",
  primaryAppId: FOCUS_TIMER.id,
  payload: {
    event: "rank.improved",
    occurredAt: OCCURRED_AT,
    app: FOCUS_TIMER,
    keyword: {
      id: "kw-de-1",
      text: "pomodoro",
      store: "APP_STORE",
      country: "de",
    },
    from: 20,
    to: 7,
    fromDepth: 200,
    toDepth: 200,
    threshold: 5,
  },
};

describe("AlertEventRow", () => {
  it("shows a bare clock and names the full moment once", () => {
    const markup = renderToStaticMarkup(
      <ViewerZoneProvider clock="12h" zone="America/Los_Angeles">
        <ul>
          <AlertEventRow item={item} isNew={false} />
        </ul>
      </ViewerZoneProvider>,
    );

    expect(markup).toContain(
      'title="Jul 3, 2026, 9:00 PM UTC-7 (Jul 4, 2026, 4:00 AM UTC)"',
    );
    expect(markup).toContain('<span aria-hidden="true">9:00 PM</span>');
    expect(markup).toContain(
      '<span class="sr-only">Jul 3, 2026, 9:00 PM UTC-7 (Jul 4, 2026, 4:00 AM UTC)</span>',
    );
    expect(markup.match(/<time[^>]*>/)?.[0]).not.toContain("aria-label");
  });

  it("shows a dash for a time it cannot read and keeps the row", () => {
    const markup = renderToStaticMarkup(
      <ViewerZoneProvider clock="12h" zone="America/Los_Angeles">
        <ul>
          <AlertEventRow item={{ ...item, occurredAt: "" }} isNew={false} />
        </ul>
      </ViewerZoneProvider>,
    );

    expect(markup).toContain("—");
    expect(markup).toContain("climbed from #20 to #7");
  });
});
